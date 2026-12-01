import {
  createCorrelationId,
  sanitizeDiagnosticText
} from "@/lib/server/adcraft/generate-ad-copy"
import {
  AdVisualGenerationError,
  generateAdvertisingVisual,
  isMalformedCredentialString,
  normalizeCredentialString
} from "@/lib/server/adcraft/generate-ad-visual"
import {
  generateCloudflareVisual,
  mapAdFormatToCloudflareDimensions
} from "@/lib/server/adcraft/generate-cloudflare-visual"
import { Database, Tables } from "@/supabase/types"
import {
  AD_FORMAT_STABILITY_MAP,
  AD_FORMATS,
  AdVisualGenerationRequestSchema,
  AdVisualResponse,
  getDefaultModelForProvider,
  getVisualProviderForModel,
  VisualProvider
} from "@/types/adcraft"
import { VALID_ENV_KEYS } from "@/types/valid-keys"
import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"
import { NextResponse } from "next/server"

export const runtime = "edge"

function jsonWithRequestId(body: any, status: number, requestId: string) {
  return NextResponse.json(body, {
    status,
    headers: { "X-Request-Id": requestId }
  })
}

export async function POST(request: Request) {
  const requestId = createCorrelationId()

  let jsonBody: any
  try {
    jsonBody = await request.json()
  } catch (err) {
    return jsonWithRequestId(
      {
        message: "Invalid JSON in request body",
        code: "INVALID_JSON",
        requestId
      },
      400,
      requestId
    )
  }

  // 1. Authenticate Request via Supabase Session Cookies
  const cookieStore = cookies()
  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value
        }
      }
    }
  )

  const {
    data: { user },
    error: authError
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return jsonWithRequestId(
      {
        message: "Authentication required. Please log in to access the Advertisement Studio.",
        code: "UNAUTHENTICATED",
        requestId
      },
      401,
      requestId
    )
  }

  // 2. Validate Visual Generation Request Parameters with Zod
  const validationResult = AdVisualGenerationRequestSchema.safeParse(jsonBody)

  if (!validationResult.success) {
    const errorDetails = validationResult.error.format()
    const firstErrorMessage =
      validationResult.error.issues[0]?.message || "Invalid visual generation parameters"

    return jsonWithRequestId(
      {
        message: firstErrorMessage,
        errors: errorDetails,
        code: "VALIDATION_FAILED",
        requestId
      },
      400,
      requestId
    )
  }

  const validatedRequest = validationResult.data
  const provider: VisualProvider =
    validatedRequest.provider ?? getVisualProviderForModel(validatedRequest.model)
  const modelId = validatedRequest.model || getDefaultModelForProvider(provider)

  // 3. Resolve Credentials Conditionally Based on Selected Provider
  let stabilityApiKey = ""
  let cloudflareAccountId = ""
  let cloudflareApiToken = ""
  const activeSecrets: string[] = []

  if (provider === "cloudflare") {
    cloudflareAccountId =
      normalizeCredentialString(
        process.env[VALID_ENV_KEYS.CLOUDFLARE_ACCOUNT_ID]
      ) || normalizeCredentialString(process.env.CLOUDFLARE_ACCOUNT_ID)
    cloudflareApiToken =
      normalizeCredentialString(
        process.env[VALID_ENV_KEYS.CLOUDFLARE_API_TOKEN]
      ) || normalizeCredentialString(process.env.CLOUDFLARE_API_TOKEN)

    if (!cloudflareAccountId || !cloudflareApiToken) {
      return jsonWithRequestId(
        {
          message:
            "Cloudflare Workers AI credentials are not configured on the server. Please contact your administrator or switch to Stability AI.",
          code: "MISSING_API_KEY",
          requestId
        },
        400,
        requestId
      )
    }

    if (
      isMalformedCredentialString(cloudflareAccountId) ||
      isMalformedCredentialString(cloudflareApiToken)
    ) {
      return jsonWithRequestId(
        {
          message:
            "Cloudflare Workers AI credentials have an invalid format. Please verify your server credentials.",
          code: "INVALID_API_KEY_OR_REQUEST",
          requestId
        },
        400,
        requestId
      )
    }

    activeSecrets.push(cloudflareAccountId, cloudflareApiToken)
  } else {
    const envStabilityKey =
      normalizeCredentialString(process.env[VALID_ENV_KEYS.STABILITY_API_KEY]) ||
      normalizeCredentialString(process.env.STABILITY_API_KEY)

    // Preserve exact Stability AI profile key lookup & env fallback
    const { data: rawProfile, error: profileError } = await supabase
      .from("profiles")
      .select("stability_api_key")
      .eq("user_id", user.id)
      .single()

    const profile = rawProfile as { stability_api_key: string | null } | null
    const hasDatabaseError =
      Boolean(profileError) && profileError?.code !== "PGRST116"

    if (hasDatabaseError) {
      console.error("AdCraft Stability profile lookup error:", {
        requestId,
        provider,
        modelId,
        errorCategory: "PROFILE_LOOKUP_FAILED",
        ...(typeof profileError?.code === "string"
          ? { dbErrorCode: profileError.code }
          : {}),
        message:
          sanitizeDiagnosticText(profileError?.message, {
            secrets: envStabilityKey ? [envStabilityKey] : undefined,
            maxLength: 150,
            stripUrls: true
          }) || "Profile lookup failed"
      })

      if (!envStabilityKey) {
        return jsonWithRequestId(
          {
            message:
              "Unable to verify your user profile due to a database error. Please try again shortly.",
            code: "PROFILE_LOOKUP_FAILED",
            requestId
          },
          503,
          requestId
        )
      }

      stabilityApiKey = envStabilityKey
    } else if (!profile) {
      return jsonWithRequestId(
        {
          message: "User profile not found. Please complete initial setup.",
          code: "PROFILE_NOT_FOUND",
          requestId
        },
        404,
        requestId
      )
    } else {
      const normalizedProfileKey = normalizeCredentialString(
        profile.stability_api_key
      )
      if (normalizedProfileKey && isMalformedCredentialString(normalizedProfileKey)) {
        return jsonWithRequestId(
          {
            message:
              "Stability AI API Key format is invalid. Please remove spaces or line breaks in Profile Settings.",
            code: "INVALID_API_KEY_OR_REQUEST",
            requestId
          },
          400,
          requestId
        )
      }
      stabilityApiKey = normalizedProfileKey || envStabilityKey
    }

    if (!stabilityApiKey) {
      return jsonWithRequestId(
        {
          message: "Stability AI API Key not found. Please set your key in Profile Settings.",
          code: "MISSING_API_KEY",
          requestId
        },
        400,
        requestId
      )
    }

    if (isMalformedCredentialString(stabilityApiKey)) {
      return jsonWithRequestId(
        {
          message:
            "Stability AI API Key format is invalid. Please verify your API key in Profile Settings.",
          code: "INVALID_API_KEY_OR_REQUEST",
          requestId
        },
        400,
        requestId
      )
    }

    activeSecrets.push(stabilityApiKey)
  }

  // 4. Verify Workspace Authorization (if workspaceId is provided)
  if (validatedRequest.workspaceId) {
    const { data: rawWorkspace, error: wsError } = await supabase
      .from("workspaces")
      .select("id, user_id")
      .eq("id", validatedRequest.workspaceId)
      .maybeSingle()

    const workspace = rawWorkspace as Tables<"workspaces"> | null

    if (wsError || !workspace || workspace.user_id !== user.id) {
      return jsonWithRequestId(
        {
          message: "Unauthorized: You do not have access to the specified workspace.",
          code: "FORBIDDEN_WORKSPACE",
          requestId
        },
        403,
        requestId
      )
    }
  }

  // 5. Generate Advertising Background Visual via Selected Provider Adapter
  console.info("AdCraft visual request started:", {
    requestId,
    provider,
    modelId
  })

  try {
    const formatKey = validatedRequest.format || "square"
    const formatConfig = AD_FORMATS[formatKey]
    const stabilityAspectRatio = AD_FORMAT_STABILITY_MAP[formatKey]

    let generatedVisual
    let generatedWidth: number | undefined
    let generatedHeight: number | undefined

    if (provider === "cloudflare") {
      const cfDims = mapAdFormatToCloudflareDimensions(formatKey)
      generatedWidth = cfDims.width
      generatedHeight = cfDims.height
      generatedVisual = await generateCloudflareVisual({
        request: validatedRequest,
        accountId: cloudflareAccountId,
        apiToken: cloudflareApiToken,
        modelId
      })
    } else {
      generatedVisual = await generateAdvertisingVisual({
        request: validatedRequest,
        apiKey: stabilityApiKey,
        modelId
      })
    }

    const responsePayload: AdVisualResponse = {
      success: true,
      data: {
        image: generatedVisual,
        format: {
          name: formatConfig.name,
          label: formatConfig.label,
          width: formatConfig.width,
          height: formatConfig.height,
          aspectRatio: formatConfig.aspectRatio,
          stabilityAspectRatio,
          ...(generatedWidth && generatedHeight
            ? { generatedWidth, generatedHeight }
            : {})
        },
        metadata: {
          provider,
          model: modelId,
          generatedAt: new Date().toISOString(),
          promptLength: validatedRequest.backgroundPrompt.length
        }
      }
    }

    return jsonWithRequestId(responsePayload, 200, requestId)
  } catch (error: any) {
    if (error instanceof AdVisualGenerationError) {
      const safeMessage =
        sanitizeDiagnosticText(error.message, {
          secrets: activeSecrets,
          maxLength: 300,
          stripUrls: true
        }) || "Visual generation failed. Please try again."

      console.error("AdVisualGenerationError:", {
        requestId,
        provider,
        modelId,
        status: error.status,
        code: error.code,
        ...(typeof error.upstreamStatus === "number"
          ? { upstreamStatus: error.upstreamStatus }
          : {}),
        message: safeMessage
      })

      return jsonWithRequestId(
        {
          message: safeMessage,
          code: error.code,
          requestId
        },
        error.status,
        requestId
      )
    }

    const safeName =
      sanitizeDiagnosticText(error?.name, {
        secrets: activeSecrets,
        maxLength: 64
      }) || "Error"
    const safeInternalMessage =
      sanitizeDiagnosticText(error?.message, {
        secrets: activeSecrets,
        maxLength: 180,
        stripUrls: true
      }) || "Unexpected error"

    console.error("Unexpected advertisement visual generation error:", {
      requestId,
      provider,
      modelId,
      name: safeName,
      message: safeInternalMessage
    })

    return jsonWithRequestId(
      {
        message: "An unexpected error occurred while generating advertising visual. Please try again.",
        code: "INTERNAL_ERROR",
        requestId
      },
      500,
      requestId
    )
  }
}
