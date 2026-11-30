import {
  AdGenerationRequest,
  DEFAULT_CLOUDFLARE_COPY_MODEL,
  GeneratedAdCopy,
  GeneratedAdCopySchema,
  resolveDefaultCloudflareCopyModel,
  SUPPORTED_CLOUDFLARE_COPY_MODELS,
  SupportedCloudflareCopyModel
} from "@/types/adcraft"
import {
  AdCopyGenerationError,
  buildAdCopySystemInstruction,
  buildAdCopyUserPrompt,
  calculateGeminiRetryDelayMs,
  cleanAndParseGeminiJson,
  createCorrelationId,
  extractSafeNetworkError,
  isRetryableGeminiHttpStatus,
  readResponseTextWithAbort,
  resolveGeminiTimeoutMs,
  sanitizeDiagnosticText,
  sleepWithAbort
} from "@/lib/server/adcraft/generate-ad-copy"

const CLOUDFLARE_PROVIDER_NAME = "Cloudflare Workers AI"
const CLOUDFLARE_ACCOUNT_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/

export const DEFAULT_CLOUDFLARE_COPY_TIMEOUT_MS = 30000
export const CLOUDFLARE_COPY_MAX_TOKENS = 1536
export const CLOUDFLARE_COPY_TOTAL_ATTEMPTS = 2

/**
 * JSON Schema 7 declaration for Cloudflare Workers AI JSON Mode (`response_format`).
 * Kept concise and free of regex/length keywords for broad Workers AI grammar compatibility,
 * while strict `GeneratedAdCopySchema` validation enforces all field bounds after parsing.
 */
export const CLOUDFLARE_AD_COPY_JSON_SCHEMA = {
  type: "object",
  properties: {
    headline: { type: "string" },
    primaryText: { type: "string" },
    description: { type: "string" },
    callToAction: { type: "string" },
    visualDirection: { type: "string" },
    backgroundPrompt: { type: "string" },
    suggestedLayout: {
      type: "object",
      properties: {
        textPlacement: {
          type: "string",
          enum: ["top", "bottom", "left", "right", "center"]
        },
        productPlacement: {
          type: "string",
          enum: ["center", "right", "bottom", "floating"]
        },
        colorPaletteSuggestion: {
          type: "array",
          items: { type: "string" }
        }
      },
      required: ["textPlacement", "productPlacement", "colorPaletteSuggestion"]
    },
    headlineAlternatives: {
      type: "array",
      items: { type: "string" }
    },
    copyAlternatives: {
      type: "array",
      items: { type: "string" }
    }
  },
  required: [
    "headline",
    "primaryText",
    "description",
    "callToAction",
    "visualDirection",
    "backgroundPrompt",
    "suggestedLayout",
    "headlineAlternatives",
    "copyAlternatives"
  ]
} as const

/**
 * Resolves the Cloudflare Workers AI REST endpoint for structured text copy generation.
 */
export function resolveCloudflareCopyEndpoint(
  accountId: string,
  modelId: SupportedCloudflareCopyModel = DEFAULT_CLOUDFLARE_COPY_MODEL
): string {
  const cleanAccountId = (accountId || "").trim()
  if (!CLOUDFLARE_ACCOUNT_ID_REGEX.test(cleanAccountId)) {
    throw new AdCopyGenerationError(
      "Cloudflare Workers AI account configuration is invalid.",
      400,
      "INVALID_CONFIGURATION"
    )
  }

  if (!SUPPORTED_CLOUDFLARE_COPY_MODELS.includes(modelId)) {
    throw new AdCopyGenerationError(
      `Unsupported Cloudflare copy model '${modelId}'. Supported models are: ${SUPPORTED_CLOUDFLARE_COPY_MODELS.join(", ")}`,
      400,
      "INVALID_MODEL"
    )
  }

  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cleanAccountId)}/ai/run/${modelId}`
}

/**
 * Resolves the timeout in ms for Cloudflare copy generation (defaults to 30s unless
 * overridden or configured via ADCRAFT_CLOUDFLARE_COPY_TIMEOUT_MS, clamped to [5s, 60s]).
 */
export function resolveCloudflareCopyTimeoutMs(overrideTimeoutMs?: number): number {
  if (overrideTimeoutMs !== undefined) {
    return resolveGeminiTimeoutMs(overrideTimeoutMs)
  }
  if (typeof process !== "undefined") {
    const raw = process.env?.ADCRAFT_CLOUDFLARE_COPY_TIMEOUT_MS
    if (raw !== undefined && raw.trim() !== "") {
      const parsed = Number(raw)
      if (Number.isFinite(parsed)) {
        return resolveGeminiTimeoutMs(parsed)
      }
    }
  }
  return DEFAULT_CLOUDFLARE_COPY_TIMEOUT_MS
}

/**
 * Builds the Workers AI REST request payload with explicit max_tokens (> default 256)
 * and JSON Schema response_format.
 */
export function buildCloudflareCopyRequestBody(request: AdGenerationRequest) {
  const systemInstruction = `${buildAdCopySystemInstruction()}

ADDITIONAL JSON OUTPUT CONSTRAINTS:
- Output ONLY a single JSON object matching the schema. Do NOT wrap it in markdown fences.
- Ensure colorPaletteSuggestion entries are valid 6-digit hex color strings starting with '#' (e.g. "#111827").
- Keep headline (10-120 chars), primaryText (40-250 chars), description (20-150 chars), callToAction (2-30 chars), visualDirection (20-300 chars), and backgroundPrompt (30-450 chars) strictly concise and within limits.`

  const userPrompt = buildAdCopyUserPrompt(request)

  return {
    messages: [
      { role: "system", content: systemInstruction },
      { role: "user", content: userPrompt }
    ],
    temperature: 0.4,
    max_tokens: CLOUDFLARE_COPY_MAX_TOKENS,
    response_format: {
      type: "json_schema",
      json_schema: CLOUDFLARE_AD_COPY_JSON_SCHEMA
    }
  }
}

function classifyCloudflareCopyHttpError(
  httpStatus: number,
  data: any,
  statusText: string,
  modelId: string
): {
  status: number
  code: string
  message: string
  errorCode?: number
  rawMessage?: string
} {
  const firstErr = Array.isArray(data?.errors) ? data.errors[0] : null
  const errCode = typeof firstErr?.code === "number" ? firstErr.code : undefined
  const rawDetails =
    (typeof firstErr?.message === "string" && firstErr.message) ||
    (typeof data?.error === "string" && data.error) ||
    statusText ||
    "Unknown upstream error"
  const lower = rawDetails.toLowerCase()

  const isQuotaOrRate =
    httpStatus === 429 ||
    httpStatus === 402 ||
    lower.includes("rate limit") ||
    lower.includes("quota") ||
    lower.includes("neuron") ||
    lower.includes("limit exceeded") ||
    lower.includes("insufficient") ||
    errCode === 3036 ||
    errCode === 4006

  if (isQuotaOrRate) {
    return {
      status: 429,
      code: "RATE_LIMIT_OR_CREDITS_EXHAUSTED",
      message:
        "Cloudflare Workers AI rate limit reached or free daily Neuron quota exhausted. Please switch to Google Gemini backup or try again later.",
      errorCode: errCode,
      rawMessage: rawDetails
    }
  }

  if (httpStatus === 401 || httpStatus === 403) {
    return {
      status: 400,
      code: "INVALID_API_KEY_OR_REQUEST",
      message:
        "Cloudflare Workers AI authentication failed. Please verify your server Cloudflare credentials or switch to Google Gemini backup.",
      errorCode: errCode,
      rawMessage: rawDetails
    }
  }

  if (httpStatus === 404) {
    return {
      status: 404,
      code: "MODEL_NOT_AVAILABLE",
      message: `Selected Cloudflare model '${modelId}' is unavailable or not enabled for your account. Please select another model or switch providers.`,
      errorCode: errCode,
      rawMessage: rawDetails
    }
  }

  if (httpStatus === 400 || httpStatus === 422) {
    return {
      status: 400,
      code: "INVALID_API_KEY_OR_REQUEST",
      message:
        "Invalid Cloudflare Workers AI copy generation request. Please check your campaign parameters.",
      errorCode: errCode,
      rawMessage: rawDetails
    }
  }

  if (isRetryableGeminiHttpStatus(httpStatus) || httpStatus >= 500) {
    return {
      status: 502,
      code: "UPSTREAM_SERVICE_UNAVAILABLE",
      message:
        "Cloudflare Workers AI service is temporarily unavailable. Please try again shortly or switch to Google Gemini backup.",
      errorCode: errCode,
      rawMessage: rawDetails
    }
  }

  return {
    status: 502,
    code: "UPSTREAM_API_ERROR",
    message:
      "Cloudflare Workers AI failed to generate advertising copy. Please try again or switch to Google Gemini backup.",
    errorCode: errCode,
    rawMessage: rawDetails
  }
}

export interface GenerateCloudflareCopyParams {
  request: AdGenerationRequest
  accountId: string
  apiToken: string
  modelId?: SupportedCloudflareCopyModel | string
  fetchFn?: typeof fetch
  requestId?: string
  timeoutMs?: number
}

/**
 * Generates structured advertising copy via Cloudflare Workers AI JSON Mode
 * without inventing unsupported product claims or exposing credentials.
 */
export async function generateCloudflareCopy({
  request,
  accountId,
  apiToken,
  modelId = resolveDefaultCloudflareCopyModel(),
  fetchFn,
  requestId,
  timeoutMs
}: GenerateCloudflareCopyParams): Promise<GeneratedAdCopy> {
  const correlationId = requestId || createCorrelationId()
  const startedAt = Date.now()
  const activeFetch =
    fetchFn ||
    (typeof fetch !== "undefined" ? fetch : (globalThis as any).fetch)

  const cleanAccountId = (accountId || "").trim()
  const cleanToken = (apiToken || "").trim()

  if (!cleanAccountId || !cleanToken) {
    throw new AdCopyGenerationError(
      "Cloudflare Workers AI credentials are not configured on the server.",
      400,
      "MISSING_API_KEY"
    )
  }

  if (!SUPPORTED_CLOUDFLARE_COPY_MODELS.includes(modelId as SupportedCloudflareCopyModel)) {
    throw new AdCopyGenerationError(
      `Unsupported Cloudflare copy model '${modelId}'. Supported models are: ${SUPPORTED_CLOUDFLARE_COPY_MODELS.join(", ")}`,
      400,
      "INVALID_MODEL"
    )
  }

  const endpoint = resolveCloudflareCopyEndpoint(
    cleanAccountId,
    modelId as SupportedCloudflareCopyModel
  )
  const requestBody = buildCloudflareCopyRequestBody(request)

  const effectiveTimeoutMs = resolveCloudflareCopyTimeoutMs(timeoutMs)
  const timeoutSeconds = Math.max(1, Math.round(effectiveTimeoutMs / 1000))
  const deadlineAt = startedAt + effectiveTimeoutMs
  const controller = new AbortController()
  let timedOut = false
  const timeoutId = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, effectiveTimeoutMs)

  let response!: Response
  let responseText = ""
  let successfulAttempt = 1

  try {
    for (let attempt = 1; attempt <= CLOUDFLARE_COPY_TOTAL_ATTEMPTS; attempt++) {
      const attemptStartedAt = Date.now()
      if (timedOut || controller.signal.aborted || attemptStartedAt >= deadlineAt) {
        console.error("AdCraft Cloudflare copy timeout:", {
          requestId: correlationId,
          provider: CLOUDFLARE_PROVIDER_NAME,
          modelId,
          attempt,
          maxAttempts: CLOUDFLARE_COPY_TOTAL_ATTEMPTS,
          errorCategory: "TIMEOUT",
          upstreamStatus: null,
          mappedStatus: 504,
          durationMs: attemptStartedAt - startedAt,
          timeoutMs: effectiveTimeoutMs,
          phase: "preflight"
        })
        throw new AdCopyGenerationError(
          `Cloudflare Workers AI request timed out after ${timeoutSeconds} seconds. Please try again or switch to Google Gemini backup.`,
          504,
          "TIMEOUT"
        )
      }

      try {
        response = await activeFetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cleanToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(requestBody),
          signal: controller.signal
        })
      } catch (err: any) {
        const now = Date.now()
        if (timedOut || err?.name === "AbortError") {
          console.error("AdCraft Cloudflare copy timeout:", {
            requestId: correlationId,
            provider: CLOUDFLARE_PROVIDER_NAME,
            modelId,
            attempt,
            maxAttempts: CLOUDFLARE_COPY_TOTAL_ATTEMPTS,
            errorCategory: "TIMEOUT",
            upstreamStatus: null,
            mappedStatus: 504,
            durationMs: now - startedAt,
            timeoutMs: effectiveTimeoutMs,
            phase: "fetch"
          })
          throw new AdCopyGenerationError(
            `Cloudflare Workers AI request timed out after ${timeoutSeconds} seconds. Please try again or switch to Google Gemini backup.`,
            504,
            "TIMEOUT"
          )
        }

        const networkMeta = extractSafeNetworkError(err, cleanToken)
        console.error("AdCraft Cloudflare copy network failure:", {
          requestId: correlationId,
          provider: CLOUDFLARE_PROVIDER_NAME,
          modelId,
          attempt,
          maxAttempts: CLOUDFLARE_COPY_TOTAL_ATTEMPTS,
          errorCategory: "UPSTREAM_NETWORK_ERROR",
          mappedStatus: 502,
          durationMs: now - startedAt,
          ...networkMeta
        })
        throw new AdCopyGenerationError(
          `Failed to connect to Cloudflare Workers AI service: ${networkMeta.errorMessage}`,
          502,
          "UPSTREAM_NETWORK_ERROR"
        )
      }

      let rawBodyText = ""
      try {
        if (typeof response.text === "function") {
          rawBodyText = await readResponseTextWithAbort(response, controller.signal)
        } else if (typeof response.json === "function") {
          const parsedBody = await response.json()
          rawBodyText = JSON.stringify(parsedBody)
        }
      } catch (err: any) {
        const now = Date.now()
        if (timedOut || err?.name === "AbortError") {
          console.error("AdCraft Cloudflare copy timeout:", {
            requestId: correlationId,
            provider: CLOUDFLARE_PROVIDER_NAME,
            modelId,
            attempt,
            maxAttempts: CLOUDFLARE_COPY_TOTAL_ATTEMPTS,
            errorCategory: "TIMEOUT",
            upstreamStatus: response?.status ?? null,
            mappedStatus: 504,
            durationMs: now - startedAt,
            timeoutMs: effectiveTimeoutMs,
            phase: "response_body"
          })
          throw new AdCopyGenerationError(
            `Cloudflare Workers AI request timed out after ${timeoutSeconds} seconds. Please try again or switch to Google Gemini backup.`,
            504,
            "TIMEOUT"
          )
        }

        const networkMeta = extractSafeNetworkError(err, cleanToken)
        console.error("AdCraft Cloudflare copy response read failure:", {
          requestId: correlationId,
          provider: CLOUDFLARE_PROVIDER_NAME,
          modelId,
          attempt,
          maxAttempts: CLOUDFLARE_COPY_TOTAL_ATTEMPTS,
          errorCategory: "UPSTREAM_NETWORK_ERROR",
          upstreamStatus: response?.status ?? null,
          mappedStatus: 502,
          durationMs: now - startedAt,
          ...networkMeta
        })
        throw new AdCopyGenerationError(
          `Failed to read response from Cloudflare Workers AI: ${networkMeta.errorMessage}`,
          502,
          "UPSTREAM_NETWORK_ERROR"
        )
      }

      if (!response.ok) {
        let errorJson: any = null
        try {
          errorJson = JSON.parse(rawBodyText)
        } catch {
          errorJson = null
        }

        const classified = classifyCloudflareCopyHttpError(
          response.status,
          errorJson,
          response.statusText || "",
          modelId
        )
        const now = Date.now()
        const remainingBudgetMs = Math.max(0, deadlineAt - now)
        const canRetry =
          isRetryableGeminiHttpStatus(response.status) &&
          attempt < CLOUDFLARE_COPY_TOTAL_ATTEMPTS
        const retryDelayMs = canRetry
          ? calculateGeminiRetryDelayMs(attempt, remainingBudgetMs)
          : null
        const willRetry = retryDelayMs !== null

        console.error("Upstream Cloudflare Workers AI copy error:", {
          requestId: correlationId,
          provider: CLOUDFLARE_PROVIDER_NAME,
          modelId,
          attempt,
          maxAttempts: CLOUDFLARE_COPY_TOTAL_ATTEMPTS,
          willRetry,
          ...(willRetry ? { retryDelayMs } : {}),
          upstreamStatus: response.status,
          mappedStatus: classified.status,
          errorCategory: classified.code,
          cfErrorCode: classified.errorCode,
          durationMs: now - startedAt,
          providerMessage:
            sanitizeDiagnosticText(classified.rawMessage, {
              secrets: [
                cleanToken,
                cleanAccountId,
                request.productDescription,
                request.productName
              ],
              maxLength: 200,
              stripUrls: true
            }) || "No details"
        })

        if (!willRetry) {
          throw new AdCopyGenerationError(
            classified.message,
            classified.status,
            classified.code
          )
        }

        try {
          await sleepWithAbort(retryDelayMs, controller.signal)
        } catch (err: any) {
          if (timedOut || err?.name === "AbortError") {
            console.error("AdCraft Cloudflare copy timeout:", {
              requestId: correlationId,
              provider: CLOUDFLARE_PROVIDER_NAME,
              modelId,
              attempt,
              maxAttempts: CLOUDFLARE_COPY_TOTAL_ATTEMPTS,
              errorCategory: "TIMEOUT",
              upstreamStatus: response.status,
              mappedStatus: 504,
              durationMs: Date.now() - startedAt,
              timeoutMs: effectiveTimeoutMs,
              phase: "retry_backoff"
            })
            throw new AdCopyGenerationError(
              `Cloudflare Workers AI request timed out after ${timeoutSeconds} seconds. Please try again or switch to Google Gemini backup.`,
              504,
              "TIMEOUT"
            )
          }
          throw err
        }

        continue
      }

      responseText = rawBodyText
      successfulAttempt = attempt
      break
    }
  } finally {
    clearTimeout(timeoutId)
  }

  let envelope: any
  try {
    envelope = JSON.parse(responseText)
  } catch {
    console.error("Cloudflare returned non-JSON copy response:", {
      requestId: correlationId,
      provider: CLOUDFLARE_PROVIDER_NAME,
      modelId,
      attempt: successfulAttempt,
      errorCategory: "MALFORMED_AI_RESPONSE",
      upstreamStatus: response.status,
      mappedStatus: 502,
      durationMs: Date.now() - startedAt
    })
    throw new AdCopyGenerationError(
      "Cloudflare Workers AI returned an invalid or unparseable response. Please try again.",
      502,
      "MALFORMED_AI_RESPONSE"
    )
  }

  if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) {
    throw new AdCopyGenerationError(
      "Cloudflare Workers AI returned an invalid response envelope. Please try again.",
      502,
      "MALFORMED_AI_RESPONSE"
    )
  }

  if (
    envelope.success === false ||
    (Array.isArray(envelope.errors) && envelope.errors.length > 0)
  ) {
    const classified = classifyCloudflareCopyHttpError(
      response.status,
      envelope,
      "Generation rejected",
      modelId
    )
    console.error("Cloudflare Workers AI returned generation failure payload:", {
      requestId: correlationId,
      provider: CLOUDFLARE_PROVIDER_NAME,
      modelId,
      attempt: successfulAttempt,
      errorCategory: classified.status === 429 ? classified.code : "GENERATION_REJECTED",
      mappedStatus: classified.status === 429 ? 429 : 502,
      cfErrorCode: classified.errorCode,
      durationMs: Date.now() - startedAt
    })
    throw new AdCopyGenerationError(
      classified.status === 429
        ? classified.message
        : "Cloudflare Workers AI could not generate structured copy for this request. Please retry or switch to Google Gemini backup.",
      classified.status === 429 ? 429 : 502,
      classified.status === 429 ? classified.code : "GENERATION_REJECTED"
    )
  }

  // Extract structured JSON payload from native `/ai/run` (`result.response`)
  // or OpenAI-compatible (`choices[0].message.content`) response shapes.
  const rawCandidate =
    envelope?.result?.response !== undefined
      ? envelope.result.response
      : envelope?.choices?.[0]?.message?.content

  if (
    rawCandidate === undefined ||
    rawCandidate === null ||
    (typeof rawCandidate === "string" && rawCandidate.trim() === "")
  ) {
    console.error("Cloudflare Workers AI returned empty copy candidate:", {
      requestId: correlationId,
      provider: CLOUDFLARE_PROVIDER_NAME,
      modelId,
      attempt: successfulAttempt,
      errorCategory: "EMPTY_CANDIDATE",
      upstreamStatus: response.status,
      mappedStatus: 502,
      durationMs: Date.now() - startedAt
    })
    throw new AdCopyGenerationError(
      "Cloudflare Workers AI returned no advertising copy content. Please try again.",
      502,
      "EMPTY_CANDIDATE"
    )
  }

  let candidateObject: any
  if (typeof rawCandidate === "string") {
    try {
      candidateObject = cleanAndParseGeminiJson(rawCandidate)
    } catch (err: any) {
      console.error("AdCraft Cloudflare copy JSON parse failed:", {
        requestId: correlationId,
        provider: CLOUDFLARE_PROVIDER_NAME,
        modelId,
        attempt: successfulAttempt,
        errorCategory: "MALFORMED_AI_RESPONSE",
        mappedStatus: 502,
        durationMs: Date.now() - startedAt
      })
      throw err
    }
  } else if (typeof rawCandidate === "object" && !Array.isArray(rawCandidate)) {
    candidateObject = rawCandidate
  } else {
    throw new AdCopyGenerationError(
      "Cloudflare Workers AI returned an unsupported response payload type.",
      502,
      "MALFORMED_AI_RESPONSE"
    )
  }

  const validation = GeneratedAdCopySchema.safeParse(candidateObject)
  if (!validation.success) {
    const issueSummary = validation.error.issues
      .map(i => `${i.path.join(".")}: ${i.message}`)
      .join("; ")
    console.error("Cloudflare copy output schema validation failed:", {
      requestId: correlationId,
      provider: CLOUDFLARE_PROVIDER_NAME,
      modelId,
      attempt: successfulAttempt,
      errorCategory: "SCHEMA_VALIDATION_ERROR",
      mappedStatus: 502,
      issueCount: validation.error.issues.length,
      failedFields: validation.error.issues.map(i => ({
        field: i.path.join(".") || "root",
        code: i.code
      })),
      durationMs: Date.now() - startedAt
    })
    throw new AdCopyGenerationError(
      `Cloudflare response failed ad copy schema validation: ${issueSummary}`,
      502,
      "SCHEMA_VALIDATION_ERROR"
    )
  }

  const usage = envelope?.result?.usage ?? envelope?.usage
  console.info("AdCraft Cloudflare copy completed:", {
    requestId: correlationId,
    provider: CLOUDFLARE_PROVIDER_NAME,
    modelId,
    attempt: successfulAttempt,
    maxAttempts: CLOUDFLARE_COPY_TOTAL_ATTEMPTS,
    upstreamStatus: response.status,
    mappedStatus: 200,
    durationMs: Date.now() - startedAt,
    ...(typeof usage?.prompt_tokens === "number"
      ? { promptTokens: usage.prompt_tokens }
      : {}),
    ...(typeof usage?.completion_tokens === "number"
      ? { completionTokens: usage.completion_tokens }
      : {})
  })

  return validation.data
}
