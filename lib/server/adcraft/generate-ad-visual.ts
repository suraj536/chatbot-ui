import { sanitizeDiagnosticText } from "@/lib/server/adcraft/generate-ad-copy"
import {
  AD_FORMAT_STABILITY_MAP,
  AdFormatName,
  AdVisualGenerationRequest,
  GeneratedAdVisual,
  GeneratedAdVisualSchema,
  SUPPORTED_STABILITY_MODELS,
  SupportedStabilityModel
} from "@/types/adcraft"

export const VISUAL_UPSTREAM_TIMEOUT_MS = 30000

export interface AdVisualErrorDiagnostics {
  requestId?: string
  upstreamStatus?: number
}

export class AdVisualGenerationError extends Error {
  status: number
  code: string
  requestId?: string
  upstreamStatus?: number

  constructor(
    message: string,
    status = 500,
    code = "VISUAL_GENERATION_FAILED",
    diagnostics?: AdVisualErrorDiagnostics
  ) {
    super(message)
    this.name = "AdVisualGenerationError"
    this.status = status
    this.code = code
    if (diagnostics?.requestId) {
      this.requestId = diagnostics.requestId
    }
    if (typeof diagnostics?.upstreamStatus === "number") {
      this.upstreamStatus = diagnostics.upstreamStatus
    }
  }
}

export function normalizeCredentialString(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

export function isMalformedCredentialString(trimmedValue: string): boolean {
  return /[\s\x00-\x1f\x7f]/.test(trimmedValue)
}

function cancelResponseBody(response: Response | undefined): void {
  try {
    const cancel = (response as any)?.body?.cancel
    if (typeof cancel === "function") {
      Promise.resolve(cancel.call((response as any).body)).catch(() => {})
    }
  } catch {
    // Best-effort cleanup for unconsumed or aborted streams
  }
}

export interface ExecuteBoundedVisualFetchParams {
  fetchFn?: typeof fetch
  url: string
  init: RequestInit
  timeoutMs?: number
  providerLabel: string
  readBodyAs: "text" | "cloudflare"
  secretsToRedact?: string[]
  requestId?: string
}

export interface ExecuteBoundedVisualFetchResult {
  response: Response
  contentType: string
  textBody?: string
  parsedJson?: any
  arrayBuffer?: ArrayBuffer
}

/**
 * Executes an upstream visual-generation HTTP call with one unified deadline
 * across request connection, response headers, and full response body reading,
 * canceling dangling streams cleanly on timeout or transport error.
 */
export async function executeBoundedVisualFetch({
  fetchFn,
  url,
  init,
  timeoutMs = VISUAL_UPSTREAM_TIMEOUT_MS,
  providerLabel,
  readBodyAs,
  secretsToRedact = [],
  requestId
}: ExecuteBoundedVisualFetchParams): Promise<ExecuteBoundedVisualFetchResult> {
  const activeFetch =
    fetchFn ||
    (typeof fetch !== "undefined" ? fetch : (globalThis as any).fetch)

  if (typeof activeFetch !== "function") {
    throw new AdVisualGenerationError(
      `${providerLabel} client transport is unavailable.`,
      500,
      "INTERNAL_ERROR",
      { requestId }
    )
  }

  const effectiveTimeoutMs =
    typeof timeoutMs === "number" && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? timeoutMs
      : VISUAL_UPSTREAM_TIMEOUT_MS
  const timeoutSeconds = Math.max(1, Math.round(effectiveTimeoutMs / 1000))

  const controller = new AbortController()
  let timedOut = false
  let abortListener: (() => void) | null = null

  const createAbortError = () => {
    const abortErr = new Error("The operation was aborted.")
    abortErr.name = "AbortError"
    return abortErr
  }

  const abortPromise = new Promise<never>((_resolve, reject) => {
    abortListener = () => reject(createAbortError())
    if (controller.signal.aborted) {
      abortListener()
      return
    }
    controller.signal.addEventListener("abort", abortListener, { once: true })
  })
  abortPromise.catch(() => {})

  const raceWithAbort = <T>(work: Promise<T>): Promise<T> => {
    if (controller.signal.aborted) {
      return Promise.reject(createAbortError())
    }
    return Promise.race([work, abortPromise])
  }

  const timeoutId = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, effectiveTimeoutMs)

  try {
    let response: Response
    try {
      response = await raceWithAbort(
        activeFetch(url, {
          ...init,
          signal: controller.signal
        })
      )
    } catch (err: any) {
      if (
        timedOut ||
        controller.signal.aborted ||
        err?.name === "AbortError"
      ) {
        throw new AdVisualGenerationError(
          `${providerLabel} request timed out after ${timeoutSeconds} seconds. Please try again.`,
          504,
          "TIMEOUT",
          { requestId }
        )
      }

      const safeNetworkMsg =
        sanitizeDiagnosticText(err?.message, {
          secrets: secretsToRedact,
          maxLength: 150,
          stripUrls: true
        }) || "Network error"

      throw new AdVisualGenerationError(
        providerLabel === "Cloudflare Workers AI"
          ? "Failed to connect to Cloudflare Workers AI service. Please try again."
          : `Failed to connect to Stability AI API: ${safeNetworkMsg}`,
        502,
        "UPSTREAM_NETWORK_ERROR",
        { requestId }
      )
    }

    const contentType =
      (typeof response.headers?.get === "function"
        ? response.headers.get("content-type")
        : ""
      )?.toLowerCase() || ""

    const wantsBinary =
      readBodyAs === "cloudflare" &&
      response.ok &&
      contentType.startsWith("image/") &&
      typeof response.arrayBuffer === "function"

    if (wantsBinary) {
      let arrayBuffer: ArrayBuffer
      try {
        arrayBuffer = await raceWithAbort(response.arrayBuffer())
      } catch (err: any) {
        cancelResponseBody(response)
        if (
          timedOut ||
          controller.signal.aborted ||
          err?.name === "AbortError"
        ) {
          throw new AdVisualGenerationError(
            `${providerLabel} request timed out after ${timeoutSeconds} seconds. Please try again.`,
            504,
            "TIMEOUT",
            { requestId, upstreamStatus: response.status }
          )
        }
        throw new AdVisualGenerationError(
          `Failed to read binary image response from ${providerLabel}.`,
          502,
          "UPSTREAM_NETWORK_ERROR",
          { requestId, upstreamStatus: response.status }
        )
      }
      return { response, contentType, arrayBuffer }
    }

    let textBody: string | undefined
    let parsedJson: any = null

    try {
      if (typeof response.text === "function") {
        textBody = await raceWithAbort(response.text())
        try {
          parsedJson = JSON.parse(textBody)
        } catch {
          parsedJson = null
        }
      } else if (typeof response.json === "function") {
        try {
          parsedJson = await raceWithAbort(response.json())
        } catch (jsonErr: any) {
          if (
            timedOut ||
            controller.signal.aborted ||
            jsonErr?.name === "AbortError"
          ) {
            throw jsonErr
          }
          const msgText = String(jsonErr?.message || "")
          if (
            response.ok &&
            !(jsonErr instanceof SyntaxError) &&
            !/json|unexpected token|syntax/i.test(msgText)
          ) {
            throw jsonErr
          }
          parsedJson = null
        }
      } else {
        cancelResponseBody(response)
      }
    } catch (err: any) {
      cancelResponseBody(response)
      if (
        timedOut ||
        controller.signal.aborted ||
        err?.name === "AbortError"
      ) {
        throw new AdVisualGenerationError(
          `${providerLabel} request timed out after ${timeoutSeconds} seconds. Please try again.`,
          504,
          "TIMEOUT",
          { requestId, upstreamStatus: response.status }
        )
      }
      const safeBodyErr =
        sanitizeDiagnosticText(err?.message, {
          secrets: secretsToRedact,
          maxLength: 150,
          stripUrls: true
        }) || "Unknown error"
      throw new AdVisualGenerationError(
        providerLabel === "Cloudflare Workers AI"
          ? "Failed to read response body from Cloudflare Workers AI."
          : `Failed to read response body from Stability AI: ${safeBodyErr}`,
        502,
        "UPSTREAM_NETWORK_ERROR",
        { requestId, upstreamStatus: response.status }
      )
    }

    return { response, contentType, textBody, parsedJson }
  } finally {
    clearTimeout(timeoutId)
    if (abortListener !== null) {
      controller.signal.removeEventListener("abort", abortListener)
    }
  }
}

/**
 * Standard negative prompt enforcing clean, advertising-ready background aesthetics.
 * Prevents text, watermarks, typography, and logos from being rendered into the background visual.
 */
export const DEFAULT_AD_NEGATIVE_PROMPT =
  "text, typography, words, letters, numbers, watermark, signature, blurry, low quality, distorted, logo, price tag, banner text, UI elements, button, person holding sign, advertisement text"

/**
 * Maps an AdCraft creative format to Stability AI's accepted aspect_ratio string.
 * - square -> "1:1"
 * - portrait -> "4:5"
 * - story -> "9:16"
 * - landscape -> "16:9" (closest supported Stability AI aspect ratio for 1.91:1 banner)
 */
export function mapAdFormatToStabilityAspectRatio(format: AdFormatName): string {
  return AD_FORMAT_STABILITY_MAP[format] || "1:1"
}

/**
 * Resolves the upstream Stability AI API endpoint based on the selected model.
 */
export function resolveStabilityEndpoint(modelId: SupportedStabilityModel): string {
  switch (modelId) {
    case "stability-image-core":
      return "https://api.stability.ai/v2beta/stable-image/generate/core"
    case "stability-image-ultra":
    case "stability-video":
    default:
      return "https://api.stability.ai/v2beta/stable-image/generate/ultra"
  }
}

function extractStabilityErrorDetails(data: any, statusText: string): string {
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    return data.errors.map((entry: any) => String(entry)).join("; ")
  }
  if (typeof data?.error?.message === "string" && data.error.message.trim()) {
    return data.error.message
  }
  if (typeof data?.message === "string" && data.message.trim()) {
    return data.message
  }
  if (typeof data?.name === "string" && data.name.trim()) {
    return data.name
  }
  return statusText || "Unknown upstream error"
}

function classifyStabilityUpstreamError(
  httpStatus: number,
  data: any,
  statusText: string
): { status: number; code: string; message: string } {
  const rawDetails = extractStabilityErrorDetails(data, statusText)
  const lower = rawDetails.toLowerCase()

  if (httpStatus === 429 || httpStatus === 402) {
    return {
      status: 429,
      code: "RATE_LIMIT_OR_CREDITS_EXHAUSTED",
      message:
        "Stability AI rate limit reached or credits exhausted. Please verify your Stability account balance or try again later."
    }
  }

  if (httpStatus === 401) {
    return {
      status: 400,
      code: "INVALID_API_KEY_OR_REQUEST",
      message:
        "Invalid or unauthorized Stability AI request. Please verify your API key in profile settings."
    }
  }

  if (httpStatus === 403) {
    if (/moderation|content[_ ]policy|nsfw|safety|flagged/.test(lower)) {
      return {
        status: 400,
        code: "GENERATION_REJECTED",
        message:
          "Stability AI could not generate an image for this prompt due to content guidelines. Please adjust your background prompt."
      }
    }
    return {
      status: 400,
      code: "INVALID_API_KEY_OR_REQUEST",
      message:
        "Invalid or unauthorized Stability AI request. Please verify your API key in profile settings."
    }
  }

  if (httpStatus === 408 || httpStatus === 504) {
    return {
      status: 504,
      code: "TIMEOUT",
      message: "Stability AI request timed out. Please try again."
    }
  }

  if (httpStatus === 413) {
    return {
      status: 400,
      code: "PAYLOAD_TOO_LARGE",
      message:
        "Stability AI request exceeded size limits. Please shorten your prompt or adjust parameters."
    }
  }

  if (httpStatus === 400 || httpStatus === 422) {
    if (
      /api[_ ]?key|unauthorized|authentication|authorization|invalid token|credential/.test(
        lower
      )
    ) {
      return {
        status: 400,
        code: "INVALID_API_KEY_OR_REQUEST",
        message:
          "Invalid or unauthorized Stability AI request. Please verify your API key in profile settings."
      }
    }
    return {
      status: 400,
      code: "INVALID_REQUEST",
      message:
        "Invalid Stability AI generation request. Please check your background prompt, seed, or model parameters."
    }
  }

  if (httpStatus === 404) {
    return {
      status: 502,
      code: "UPSTREAM_MODEL_UNAVAILABLE",
      message:
        "Selected Stability AI model endpoint is unavailable. Please try again or switch models."
    }
  }

  if (httpStatus >= 500) {
    return {
      status: 502,
      code: "UPSTREAM_SERVICE_UNAVAILABLE",
      message:
        "Stability AI service is temporarily unavailable. Please try again shortly."
    }
  }

  return {
    status: 502,
    code: "UPSTREAM_API_ERROR",
    message:
      "Stability AI service is temporarily unavailable. Please try again shortly."
  }
}

export interface GenerateAdVisualParams {
  request: AdVisualGenerationRequest
  apiKey: string
  modelId?: SupportedStabilityModel | string
  fetchFn?: typeof fetch
  timeoutMs?: number
  requestId?: string
}

/**
 * Invokes Stability AI to generate an advertising background visual.
 */
export async function generateAdvertisingVisual({
  request,
  apiKey,
  modelId = "stability-image-ultra",
  fetchFn,
  timeoutMs = VISUAL_UPSTREAM_TIMEOUT_MS,
  requestId
}: GenerateAdVisualParams): Promise<GeneratedAdVisual> {
  const cleanApiKey = normalizeCredentialString(apiKey)

  if (!cleanApiKey) {
    throw new AdVisualGenerationError(
      "Stability AI API Key not found. Please configure it in your profile settings or environment variables.",
      400,
      "MISSING_API_KEY",
      { requestId }
    )
  }

  if (isMalformedCredentialString(cleanApiKey)) {
    throw new AdVisualGenerationError(
      "Invalid Stability AI API key format. Please verify your API key in profile settings.",
      400,
      "INVALID_API_KEY_OR_REQUEST",
      { requestId }
    )
  }

  if (!SUPPORTED_STABILITY_MODELS.includes(modelId as any)) {
    throw new AdVisualGenerationError(
      `Unsupported Stability model '${modelId}'. Supported models are: ${SUPPORTED_STABILITY_MODELS.join(", ")}`,
      400,
      "INVALID_MODEL",
      { requestId }
    )
  }

  const endpoint = resolveStabilityEndpoint(modelId as SupportedStabilityModel)
  const stabilityAspectRatio = mapAdFormatToStabilityAspectRatio(request.format || "square")

  const negativePrompt = request.negativePrompt
    ? `${DEFAULT_AD_NEGATIVE_PROMPT}, ${request.negativePrompt.trim()}`
    : DEFAULT_AD_NEGATIVE_PROMPT

  const formData = new FormData()
  formData.append("prompt", request.backgroundPrompt)
  formData.append("aspect_ratio", stabilityAspectRatio)
  formData.append("negative_prompt", negativePrompt)
  formData.append("output_format", "webp")

  if (typeof request.seed === "number") {
    formData.append("seed", String(request.seed))
  }

  const { response, textBody, parsedJson: data } = await executeBoundedVisualFetch({
    fetchFn,
    url: endpoint,
    init: {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cleanApiKey}`,
        Accept: "application/json"
      },
      body: formData
    },
    timeoutMs,
    providerLabel: "Stability AI",
    readBodyAs: "text",
    secretsToRedact: [cleanApiKey],
    requestId
  })

  if (!response.ok) {
    const classified = classifyStabilityUpstreamError(
      response.status,
      data,
      response.statusText || ""
    )

    const rawDetails = extractStabilityErrorDetails(
      data,
      response.statusText || ""
    )
    const sanitizedDetails =
      sanitizeDiagnosticText(rawDetails, {
        secrets: [cleanApiKey],
        maxLength: 150,
        stripUrls: true
      }) || "No details"

    console.error("Upstream Stability API error encountered:", {
      ...(requestId ? { requestId } : {}),
      modelId,
      status: response.status,
      statusText: response.statusText,
      code: classified.code,
      detailsSnippet: sanitizedDetails
    })

    throw new AdVisualGenerationError(
      classified.message,
      classified.status,
      classified.code,
      { requestId, upstreamStatus: response.status }
    )
  }

  if (!data || typeof data !== "object") {
    console.error("Stability returned non-JSON response:", {
      ...(requestId ? { requestId } : {}),
      modelId,
      status: response.status,
      responseLength: textBody?.length || 0
    })
    throw new AdVisualGenerationError(
      "Stability AI returned an invalid or unparseable response. Please try again.",
      502,
      "MALFORMED_AI_RESPONSE",
      { requestId, upstreamStatus: response.status }
    )
  }

  if (data.errors && Array.isArray(data.errors) && data.errors.length > 0) {
    const sanitizedRejection =
      sanitizeDiagnosticText(
        data.errors.map((entry: any) => String(entry)).join("; "),
        {
          secrets: [cleanApiKey],
          maxLength: 180,
          stripUrls: true
        }
      ) || "Generation rejected"
    console.error("Stability returned generation error in payload:", {
      ...(requestId ? { requestId } : {}),
      modelId,
      status: response.status,
      detailsSnippet: sanitizedRejection
    })
    throw new AdVisualGenerationError(
      "Stability AI was unable to generate the image. Please try a different prompt.",
      502,
      "GENERATION_REJECTED",
      { requestId, upstreamStatus: response.status }
    )
  }

  if (!data.image || typeof data.image !== "string" || data.image.trim() === "") {
    throw new AdVisualGenerationError(
      "Stability AI returned an empty image result.",
      502,
      "EMPTY_IMAGE_RESPONSE",
      { requestId, upstreamStatus: response.status }
    )
  }

  const base64 = data.image.trim()
  const dataUrl = `data:image/webp;base64,${base64}`

  const generatedVisual: GeneratedAdVisual = {
    base64,
    dataUrl,
    format: "webp",
    aspectRatio: stabilityAspectRatio,
    finishReason: data.finish_reason || "SUCCESS",
    seed: typeof data.seed === "number" ? data.seed : undefined
  }

  const validation = GeneratedAdVisualSchema.safeParse(generatedVisual)
  if (!validation.success) {
    const issues = validation.error.issues.map(i => i.message).join("; ")
    throw new AdVisualGenerationError(
      `Generated image payload failed validation: ${issues}`,
      502,
      "SCHEMA_VALIDATION_ERROR",
      { requestId, upstreamStatus: response.status }
    )
  }

  return validation.data
}
