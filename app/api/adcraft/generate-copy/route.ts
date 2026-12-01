import {
  AdCopyGenerationError,
  createCorrelationId,
  GeminiRequestPhase,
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

const ALLOWED_FAILURE_PHASES = new Set<GeminiRequestPhase>([
  "request_preparation",
  "fetch",
  "response_headers",
  "response_stream",
  "response_parsing",
  "retry",
  "completed"
])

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
    const envGeminiKey =
      typeof process.env[VALID_ENV_KEYS.GOOGLE_GEMINI_API_KEY] === "string"
        ? process.env[VALID_ENV_KEYS.GOOGLE_GEMINI_API_KEY]!.trim()
        : ""

    // Preserve exact Gemini profile key lookup & env fallback
    const { data: rawProfile, error: profileError } = await supabase
      .from("profiles")
      .select("google_gemini_api_key")
      .eq("user_id", user.id)
      .single()

    const profile = rawProfile as { google_gemini_api_key: string | null } | null
    const hasDatabaseError =
      Boolean(profileError) && profileError?.code !== "PGRST116"

    if (hasDatabaseError) {
      console.error("AdCraft Gemini profile lookup error:", {
        requestId,
        provider: providerDisplayName,
        modelId,
        errorCategory: "PROFILE_LOOKUP_FAILED",
        ...(typeof profileError?.code === "string"
          ? { dbErrorCode: profileError.code }
          : {}),
        message:
          sanitizeDiagnosticText(profileError?.message, {
            secrets: envGeminiKey ? [envGeminiKey] : undefined,
            maxLength: 150,
            stripUrls: true
          }) || "Profile lookup failed"
      })

      if (!envGeminiKey) {
        return jsonWithRequestId(
          {
            message:
              "Unable to verify your user profile due to a database error. Please try again shortly.",
            code: "PROFILE_LOOKUP_FAILED"
          },
          503,
          requestId
        )
      }

      geminiApiKey = envGeminiKey
    } else if (!profile) {
      return jsonWithRequestId(
        {
          message: "User profile not found. Please complete initial setup.",
          code: "PROFILE_NOT_FOUND"
        },
        404,
        requestId
      )
    } else {
      const normalizedProfileKey =
        typeof profile.google_gemini_api_key === "string"
          ? profile.google_gemini_api_key.trim()
          : ""
      geminiApiKey = normalizedProfileKey || envGeminiKey
    }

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
      const safeProviderErrorCode =
        typeof error.diagnostics?.providerErrorCode === "number" &&
        Number.isFinite(error.diagnostics.providerErrorCode)
          ? error.diagnostics.providerErrorCode
          : typeof error.diagnostics?.providerErrorCode === "string"
            ? sanitizeDiagnosticText(error.diagnostics.providerErrorCode, {
                secrets: activeSecrets,
                maxLength: 64,
                stripUrls: true
              })
            : undefined
      const safeFailurePhase =
        typeof error.diagnostics?.failurePhase === "string" &&
        ALLOWED_FAILURE_PHASES.has(error.diagnostics.failurePhase)
          ? error.diagnostics.failurePhase
          : undefined
      const safeDiagnosticsModelId = error.diagnostics?.modelId
        ? sanitizeDiagnosticText(error.diagnostics.modelId, {
            secrets: activeSecrets,
            maxLength: 100,
            stripUrls: true
          }) || modelId
        : modelId
      const safeFinishReason =
        typeof error.diagnostics?.finishReason === "string"
          ? sanitizeDiagnosticText(error.diagnostics.finishReason, {
              secrets: activeSecrets,
              maxLength: 64,
              stripUrls: true
            })
          : undefined

      const safeDiagnostics = error.diagnostics
        ? {
            ...(safeDiagnosticsModelId ? { modelId: safeDiagnosticsModelId } : {}),
            ...(typeof error.diagnostics.timeoutMs === "number" &&
            Number.isFinite(error.diagnostics.timeoutMs) &&
            error.diagnostics.timeoutMs > 0
              ? { timeoutMs: error.diagnostics.timeoutMs }
              : {}),
            ...(safeFailurePhase ? { failurePhase: safeFailurePhase } : {}),
            ...(typeof error.diagnostics.attempt === "number" &&
            Number.isFinite(error.diagnostics.attempt) &&
            error.diagnostics.attempt >= 1
              ? { attempt: error.diagnostics.attempt }
              : {}),
            ...(typeof error.diagnostics.headersDurationMs === "number" &&
            Number.isFinite(error.diagnostics.headersDurationMs) &&
            error.diagnostics.headersDurationMs >= 0
              ? { headersDurationMs: error.diagnostics.headersDurationMs }
              : {}),
            ...(typeof error.diagnostics.streamDurationMs === "number" &&
            Number.isFinite(error.diagnostics.streamDurationMs) &&
            error.diagnostics.streamDurationMs >= 0
              ? { streamDurationMs: error.diagnostics.streamDurationMs }
              : {}),
            ...(typeof error.diagnostics.upstreamStatus === "number"
              ? { upstreamStatus: error.diagnostics.upstreamStatus }
              : {}),
            ...(safeProviderErrorCode !== undefined
              ? { providerErrorCode: safeProviderErrorCode }
              : {}),
            ...(safeFinishReason ? { finishReason: safeFinishReason } : {}),
            ...(safeProviderReason ? { providerReason: safeProviderReason } : {}),
            ...(typeof error.diagnostics.retryCount === "number"
              ? { retryCount: error.diagnostics.retryCount }
              : {}),
            ...(typeof error.diagnostics.retryAfterSeconds === "number"
              ? { retryAfterSeconds: error.diagnostics.retryAfterSeconds }
              : {})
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
        ...(safeDiagnostics?.failurePhase !== undefined
          ? { failurePhase: safeDiagnostics.failurePhase }
          : {}),
        ...(safeDiagnostics?.timeoutMs !== undefined
          ? { timeoutMs: safeDiagnostics.timeoutMs }
          : {}),
        ...(safeDiagnostics?.attempt !== undefined
          ? { attempt: safeDiagnostics.attempt }
          : {}),
        ...(safeDiagnostics?.headersDurationMs !== undefined
          ? { headersDurationMs: safeDiagnostics.headersDurationMs }
          : {}),
        ...(safeDiagnostics?.streamDurationMs !== undefined
          ? { streamDurationMs: safeDiagnostics.streamDurationMs }
          : {}),
        ...(safeDiagnostics?.upstreamStatus !== undefined
          ? { upstreamStatus: safeDiagnostics.upstreamStatus }
          : {}),
        ...(safeDiagnostics?.providerErrorCode !== undefined
          ? {
              ...(provider === "cloudflare"
                ? { cfErrorCode: safeDiagnostics.providerErrorCode }
                : {}),
              providerErrorCode: safeDiagnostics.providerErrorCode
            }
          : {}),
        ...(safeDiagnostics?.retryCount !== undefined
          ? { retryCount: safeDiagnostics.retryCount }
          : {}),
        ...(safeDiagnostics?.finishReason
          ? { finishReason: safeDiagnostics.finishReason }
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
