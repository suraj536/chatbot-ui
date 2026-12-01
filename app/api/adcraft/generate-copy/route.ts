import {
  AdCopyGenerationError,
  createCorrelationId,
  sanitizeDiagnosticText
} from "@/lib/server/adcraft/generate-ad-copy"
import { generateStudioAdCopy } from "@/lib/server/adcraft/generate-studio-copy"
import { Database, Tables } from "@/supabase/types"
import {
  AD_FORMATS,
  AdCopyResponse,
  AdGenerationRequestSchema,
  CopyProvider,
  getCopyProviderForModel,
  resolveDefaultCopyModel,
  resolveDefaultCopyProvider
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

function getProviderDisplayName(provider: CopyProvider): string {
  if (provider === "gemini") return "Google Gemini"
  if (provider === "template") return "Deterministic Template"
  return "Cloudflare Workers AI"
}

export async function POST(request: Request) {
  const requestId = createCorrelationId()
  const startedAt = Date.now()

  let jsonBody: any
  try {
    jsonBody = await request.json()
  } catch (err) {
    return jsonWithRequestId(
      {
        message: "Invalid JSON in request body",
        code: "INVALID_JSON"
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
        code: "UNAUTHENTICATED"
      },
      401,
      requestId
    )
  }

  // 2. Validate Advertising Request Parameters with Zod (before provider credential lookup)
  const validationResult = AdGenerationRequestSchema.safeParse(jsonBody)

  if (!validationResult.success) {
    const errorDetails = validationResult.error.format()
    const firstErrorMessage =
      validationResult.error.issues[0]?.message || "Invalid advertising request parameters"

    return jsonWithRequestId(
      {
        message: firstErrorMessage,
        errors: errorDetails,
        code: "VALIDATION_FAILED"
      },
      400,
      requestId
    )
  }

  const validatedRequest = validationResult.data
  const provider: CopyProvider =
    validatedRequest.provider ??
    (validatedRequest.model
      ? getCopyProviderForModel(validatedRequest.model)
      : resolveDefaultCopyProvider())
  const modelId =
    validatedRequest.model || resolveDefaultCopyModel(provider)
  const providerDisplayName = getProviderDisplayName(provider)

  // 3. Resolve Credentials Conditionally Based on Selected Provider
  let cloudflareAccountId = ""
  let cloudflareApiToken = ""
  let geminiApiKey = ""

  if (provider === "cloudflare") {
    cloudflareAccountId =
      process.env[VALID_ENV_KEYS.CLOUDFLARE_ACCOUNT_ID] ||
      process.env.CLOUDFLARE_ACCOUNT_ID ||
      ""
    cloudflareApiToken =
      process.env[VALID_ENV_KEYS.CLOUDFLARE_API_TOKEN] ||
      process.env.CLOUDFLARE_API_TOKEN ||
      ""

    if (!cloudflareAccountId.trim() || !cloudflareApiToken.trim()) {
      return jsonWithRequestId(
        {
          message:
            "Cloudflare Workers AI credentials are not configured on the server. Please switch to Google Gemini backup or generate a Template draft.",
          code: "MISSING_API_KEY"
        },
        400,
        requestId
      )
    }
  } else if (provider === "gemini") {
    // Preserve exact Gemini profile key lookup & env fallback
    const { data: rawProfile } = await supabase
      .from("profiles")
      .select("google_gemini_api_key")
      .eq("user_id", user.id)
      .single()

    const profile = rawProfile as { google_gemini_api_key: string | null } | null

    if (!profile) {
      return jsonWithRequestId(
        {
          message: "User profile not found. Please complete initial setup.",
          code: "PROFILE_NOT_FOUND"
        },
        404,
        requestId
      )
    }

    geminiApiKey =
      profile.google_gemini_api_key ||
      process.env[VALID_ENV_KEYS.GOOGLE_GEMINI_API_KEY] ||
      ""

    if (!geminiApiKey || geminiApiKey.trim() === "") {
      return jsonWithRequestId(
        {
          message: "Google Gemini API Key not found. Please set your key in Profile Settings.",
          code: "MISSING_API_KEY"
        },
        400,
        requestId
      )
    }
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
          code: "FORBIDDEN_WORKSPACE"
        },
        403,
        requestId
      )
    }
  }

  // 5. Generate Structured Advertising Copy via Provider-Independent Orchestrator
  console.info("AdCraft copy request started:", {
    requestId,
    provider: providerDisplayName,
    modelId
  })

  try {
    const result = await generateStudioAdCopy({
      request: validatedRequest,
      provider,
      modelId,
      cloudflareAccountId,
      cloudflareApiToken,
      geminiApiKey,
      requestId
    })

    const formatConfig = AD_FORMATS[validatedRequest.format || "square"]

    const responsePayload: AdCopyResponse = {
      success: true,
      data: {
        copy: result.copy,
        platform: validatedRequest.platform,
        format: {
          name: formatConfig.name,
          label: formatConfig.label,
          width: formatConfig.width,
          height: formatConfig.height,
          aspectRatio: formatConfig.aspectRatio
        },
        metadata: {
          provider: result.provider,
          model: result.modelId,
          source: result.source,
          generatedAt: new Date().toISOString(),
          productName: validatedRequest.productName,
          brandName: validatedRequest.brandName
        }
      }
    }

    console.info("AdCraft copy request completed:", {
      requestId,
      provider: providerDisplayName,
      modelId: result.modelId,
      source: result.source,
      mappedStatus: 200,
      durationMs: Date.now() - startedAt
    })

    return jsonWithRequestId(responsePayload, 200, requestId)
  } catch (error: any) {
    const durationMs = Date.now() - startedAt
    const activeSecrets = [
      cloudflareApiToken,
      cloudflareAccountId,
      geminiApiKey
    ].filter(Boolean)

    if (error instanceof AdCopyGenerationError) {
      const safeProviderReason = error.diagnostics?.providerReason
        ? sanitizeDiagnosticText(error.diagnostics.providerReason, {
            secrets: activeSecrets,
            maxLength: 180,
            stripUrls: true
          })
        : undefined

      const safeDiagnostics = error.diagnostics
        ? {
            ...(typeof error.diagnostics.upstreamStatus === "number"
              ? { upstreamStatus: error.diagnostics.upstreamStatus }
              : {}),
            ...(error.diagnostics.providerErrorCode !== undefined &&
            error.diagnostics.providerErrorCode !== null
              ? { providerErrorCode: error.diagnostics.providerErrorCode }
              : {}),
            ...(safeProviderReason ? { providerReason: safeProviderReason } : {}),
            ...(typeof error.diagnostics.retryCount === "number"
              ? { retryCount: error.diagnostics.retryCount }
              : {}),
            ...(typeof error.diagnostics.retryAfterSeconds === "number"
              ? { retryAfterSeconds: error.diagnostics.retryAfterSeconds }
              : {}),
            ...(modelId ? { modelId } : {})
          }
        : undefined

      console.error("AdCopyGenerationError:", {
        requestId,
        provider: providerDisplayName,
        modelId,
        errorCategory: error.code,
        mappedStatus: error.status,
        durationMs,
        errorName: error.name,
        status: error.status,
        code: error.code,
        ...(safeDiagnostics?.upstreamStatus !== undefined
          ? { upstreamStatus: safeDiagnostics.upstreamStatus }
          : {}),
        ...(safeDiagnostics?.providerErrorCode !== undefined
          ? { cfErrorCode: safeDiagnostics.providerErrorCode }
          : {}),
        ...(safeDiagnostics?.retryCount !== undefined
          ? { retryCount: safeDiagnostics.retryCount }
          : {}),
        ...(safeDiagnostics?.providerReason
          ? { providerMessage: safeDiagnostics.providerReason }
          : {}),
        message: sanitizeDiagnosticText(error.message, {
          secrets: activeSecrets,
          maxLength: 200,
          stripUrls: true
        })
      })

      return jsonWithRequestId(
        {
          message: error.message,
          code: error.code,
          ...(safeDiagnostics ? { diagnostics: safeDiagnostics } : {})
        },
        error.status,
        requestId
      )
    }

    const cause = error?.cause as any
    console.error("Unexpected advertisement copy generation error:", {
      requestId,
      provider: providerDisplayName,
      modelId,
      errorCategory: "INTERNAL_ERROR",
      mappedStatus: 500,
      durationMs,
      name: typeof error?.name === "string" ? error.name : "Error",
      message:
        sanitizeDiagnosticText(error?.message, {
          secrets: activeSecrets,
          maxLength: 150,
          stripUrls: true
        }) || "Unexpected error",
      ...(typeof cause?.code === "string" ? { causeCode: cause.code } : {}),
      ...(typeof cause?.errno === "number" || typeof cause?.errno === "string"
        ? { causeErrno: cause.errno }
        : {}),
      ...(typeof cause?.syscall === "string"
        ? { causeSyscall: cause.syscall }
        : {})
    })

    return jsonWithRequestId(
      {
        message: "An unexpected error occurred while generating advertising copy. Please try again.",
        code: "INTERNAL_ERROR"
      },
      500,
      requestId
    )
  }
}
