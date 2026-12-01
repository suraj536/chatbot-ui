import {
  AD_FORMATS,
  AdGenerationRequest,
  GeneratedAdCopy,
  GeneratedAdCopySchema,
  resolveDefaultGeminiModel,
  SUPPORTED_GEMINI_MODELS,
  SupportedGeminiModel
} from "@/types/adcraft"

export type GeminiRequestPhase =
  | "request_preparation"
  | "fetch"
  | "response_headers"
  | "response_stream"
  | "response_parsing"
  | "retry"
  | "completed"

export interface AdCopyErrorDiagnostics {
  modelId?: string
  timeoutMs?: number
  failurePhase?: GeminiRequestPhase
  attempt?: number
  headersDurationMs?: number
  streamDurationMs?: number
  upstreamStatus?: number
  providerErrorCode?: number | string
  providerReason?: string
  finishReason?: string
  retryCount?: number
  retryAfterSeconds?: number
}

export class AdCopyGenerationError extends Error {
  status: number
  code: string
  diagnostics?: AdCopyErrorDiagnostics

  constructor(
    message: string,
    status = 500,
    code = "GENERATION_FAILED",
    diagnostics?: AdCopyErrorDiagnostics
  ) {
    super(message)
    this.name = "AdCopyGenerationError"
    this.status = status
    this.code = code
    if (diagnostics && Object.keys(diagnostics).length > 0) {
      this.diagnostics = diagnostics
    }
  }
}

/**
 * Builds the strict advertising system instruction enforcing accuracy and compliance.
 */
export function buildAdCopySystemInstruction(): string {
  return `You are AdCraft AI's Senior Advertising Creative Director & Copywriting Engine.
Your role is to write high-converting, professional advertising copy and visual background direction for product campaigns.

STRICT ACCURACY RULES (CRITICAL):
1. Product Accuracy:
   - Do NOT invent product attributes, materials, dimensions, or technical specifications.
   - Do NOT invent product benefits not supplied or reasonably supported by the product description.
   - Do NOT invent false certifications, customer reviews, testimonials, clinical claims, warranties, or regulatory guarantees.
   - NEVER alter or misspell the provided product name.

2. Pricing & Offers Accuracy:
   - NEVER invent a price, discount percentage, promo code, or promotional offer.
   - ONLY reference the price or offer if explicitly provided in the user request.
   - If no price or offer was provided, do NOT mention any price, discount, or sale in the copy.

3. Platform & Copy Rules:
   - Tailor the headline length, tone, and character density to the specified platform (Instagram, Facebook, Google Ads, LinkedIn, Twitter, TikTok).
   - Match the requested advertising tone (Professional, Urgent, Casual, Luxurious, Playful, Inspirational).
   - Keep the Call-To-Action (CTA) punchy, action-oriented, and aligned with the campaign objective.

4. Visual Background Prompt Rules (FOR STABILITY AI):
   - The "backgroundPrompt" is fed into an image diffusion model to generate an atmospheric aesthetic backdrop.
   - It MUST NEVER instruct the model to render words, letters, text overlays, price tags, logos, or UI elements (diffusion models fail at text).
   - It MUST describe clean studio lighting, realistic textures, cinematic lighting, and negative space where the product photo and text can be composited.
   - Respect the specified creative aspect ratio.

OUTPUT FORMAT:
You MUST respond ONLY with a single raw, valid, parseable JSON object (no markdown fences or surrounding text) matching this exact schema:
{
  "headline": "Punchy main hook / headline (10-60 characters)",
  "primaryText": "Compelling primary advertising copy (20-250 characters)",
  "description": "Supporting description or subhead (10-150 characters)",
  "callToAction": "Action-oriented CTA phrase (2-30 characters)",
  "visualDirection": "Concise art direction notes explaining layout, placement, and visual hierarchy (20-400 characters)",
  "backgroundPrompt": "Detailed commercial background visual prompt with NO text, NO words, studio lighting, and negative space for product (30-500 characters)",
  "suggestedLayout": {
    "textPlacement": "top" | "bottom" | "left" | "right" | "center",
    "productPlacement": "center" | "right" | "bottom" | "floating",
    "colorPaletteSuggestion": ["#111827", "#F8FAFC", "#2563EB"]
  },
  "headlineAlternatives": ["Alternative headline 1", "Alternative headline 2"],
  "copyAlternatives": ["Alternative primary copy 1", "Alternative primary copy 2"]
}
CONSTRAINTS:
- "colorPaletteSuggestion" entries MUST be 1-4 valid 6-digit hex color strings starting with '#' (e.g. "#111827").
- Provide 2-3 concise alternatives in "headlineAlternatives" and "copyAlternatives" (never exceed 5).`
}

/**
 * Builds the user prompt detailing the product, audience, and campaign parameters.
 */
export function buildAdCopyUserPrompt(request: AdGenerationRequest): string {
  const parts: string[] = []

  parts.push("PRODUCT INFORMATION:")
  parts.push(`- Product Name: ${request.productName}`)
  parts.push(`- Product Description: ${request.productDescription}`)

  if (request.brandName) {
    parts.push(`- Brand Name: ${request.brandName}`)
  }
  if (request.productFeatures && request.productFeatures.length > 0) {
    parts.push(`- Key Features:\n  * ${request.productFeatures.join("\n  * ")}`)
  }
  if (request.price) {
    parts.push(`- Exact Price: ${request.price}`)
  }
  if (request.offer) {
    parts.push(`- Exact Promotional Offer: ${request.offer}`)
  }

  parts.push("\nCAMPAIGN PARAMETERS:")
  parts.push(`- Advertising Platform: ${request.platform.toUpperCase()}`)
  parts.push(`- Copywriting Tone: ${request.tone.toUpperCase()}`)
  const formatMeta = AD_FORMATS[request.format || "square"]
  parts.push(
    `- Creative Format: ${formatMeta.label} (${formatMeta.width}x${formatMeta.height}, Aspect Ratio ${formatMeta.aspectRatio})`
  )

  if (request.targetAudience) {
    parts.push(`- Target Audience: ${request.targetAudience}`)
  }
  if (request.campaignObjective) {
    parts.push(`- Campaign Objective: ${request.campaignObjective}`)
  }
  if (request.callToAction) {
    parts.push(`- Preferred Call to Action: ${request.callToAction}`)
  }
  if (request.brandColors && request.brandColors.length > 0) {
    parts.push(`- Brand Colors: ${request.brandColors.join(", ")}`)
  }

  parts.push(
    "\nGenerate the complete, structured advertising copy and visual background prompt now as a JSON object adhering to all accuracy rules."
  )

  return parts.join("\n")
}

/**
 * Safely parses and cleans raw Gemini text output into a valid JSON object.
 */
export function cleanAndParseGeminiJson(rawText: string): any {
  if (!rawText || typeof rawText !== "string") {
    throw new AdCopyGenerationError("Empty response received from Gemini", 502, "EMPTY_RESPONSE")
  }

  let cleaned = rawText.trim()

  // Remove markdown code fences if present (e.g. ```json ... ```)
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim()
  }

  // Find outermost JSON object if surrounded by extra text
  const firstBrace = cleaned.indexOf("{")
  const lastBrace = cleaned.lastIndexOf("}")

  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.substring(firstBrace, lastBrace + 1)
  }

  try {
    return JSON.parse(cleaned)
  } catch (err: any) {
    throw new AdCopyGenerationError(
      `Malformed JSON returned by Gemini: ${err.message}`,
      502,
      "MALFORMED_AI_RESPONSE"
    )
  }
}

export interface GenerateAdCopyParams {
  request: AdGenerationRequest
  apiKey: string
  modelId?: SupportedGeminiModel | string
  fetchFn?: typeof fetch
  requestId?: string
  timeoutMs?: number
}

const GEMINI_PROVIDER_NAME = "Google Gemini"
export const DEFAULT_GEMINI_TIMEOUT_MS = 45000
export const MIN_GEMINI_TIMEOUT_MS = 5000
export const MAX_GEMINI_TIMEOUT_MS = 60000
export const MAX_GEMINI_RETRY_ATTEMPTS = 2
export const GEMINI_TOTAL_ATTEMPTS = 1 + MAX_GEMINI_RETRY_ATTEMPTS
export const GEMINI_RETRY_BASE_DELAY_MS = 500
export const GEMINI_RETRY_MAX_DELAY_MS = 2000
export const MIN_GEMINI_RETRY_WINDOW_MS = 2000

/**
 * Returns true only for transient Gemini upstream HTTP statuses safe to retry.
 */
export function isRetryableGeminiHttpStatus(status: number): boolean {
  return status === 500 || status === 503
}

/**
 * Calculates exponential backoff delay with jitter bounded inside the remaining request deadline.
 * Returns null if insufficient budget remains for backoff plus a viable retry attempt.
 */
export function calculateGeminiRetryDelayMs(
  attempt: number,
  remainingBudgetMs: number,
  options?: {
    baseDelayMs?: number
    maxDelayMs?: number
    minAttemptWindowMs?: number
    randomFn?: () => number
  }
): number | null {
  if (!Number.isFinite(remainingBudgetMs) || remainingBudgetMs <= 0) {
    return null
  }

  const baseDelayMs = options?.baseDelayMs ?? GEMINI_RETRY_BASE_DELAY_MS
  const maxDelayMs = options?.maxDelayMs ?? GEMINI_RETRY_MAX_DELAY_MS
  const minAttemptWindowMs =
    options?.minAttemptWindowMs ?? MIN_GEMINI_RETRY_WINDOW_MS
  const randomFn = options?.randomFn ?? Math.random

  const exponentialDelay = baseDelayMs * Math.pow(2, Math.max(0, attempt - 1))
  const cappedDelay = Math.min(maxDelayMs, exponentialDelay)
  const clampedRandom = Math.min(1, Math.max(0, randomFn()))
  const jitteredDelay = Math.max(
    0,
    Math.round(cappedDelay * (0.5 + 0.5 * clampedRandom))
  )

  if (remainingBudgetMs - jitteredDelay < minAttemptWindowMs) {
    return null
  }

  return jitteredDelay
}

export function sleepWithAbort(delayMs: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(createAbortError())
  }
  if (delayMs <= 0) {
    return Promise.resolve()
  }

  return new Promise<void>((resolve, reject) => {
    let settled = false
    const onAbort = () => {
      if (settled) return
      settled = true
      clearTimeout(timerId)
      reject(createAbortError())
    }

    const timerId = setTimeout(() => {
      if (settled) return
      settled = true
      signal.removeEventListener("abort", onAbort)
      resolve()
    }, delayMs)

    signal.addEventListener("abort", onAbort, { once: true })
  })
}

function classifyUpstreamHttpError(
  upstreamStatus: number,
  modelId: string,
  rawProviderMessage?: unknown
) {
  if (upstreamStatus === 429) {
    return {
      status: 429,
      code: "RATE_LIMIT_EXCEEDED",
      sanitizedMessage:
        "Google Gemini rate limit reached or quota exhausted. Please check your account quota or try again later."
    }
  }
  if (upstreamStatus === 401 || upstreamStatus === 403) {
    return {
      status: 400,
      code: "INVALID_API_KEY_OR_REQUEST",
      sanitizedMessage:
        "Invalid or unauthorized Google Gemini API request. Please verify your API key in profile settings."
    }
  }
  if (upstreamStatus === 400) {
    const isKeyInvalidError =
      typeof rawProviderMessage === "string" &&
      /\b(api[_ ]?key[_ ]?invalid|invalid[_ ]?api[_ ]?key|api key not valid)\b/i.test(
        rawProviderMessage
      )
    if (isKeyInvalidError) {
      return {
        status: 400,
        code: "INVALID_API_KEY_OR_REQUEST",
        sanitizedMessage:
          "Invalid or unauthorized Google Gemini API request. Please verify your API key in profile settings."
      }
    }
    return {
      status: 400,
      code: "INVALID_REQUEST",
      sanitizedMessage:
        "Google Gemini rejected the request parameters or configuration. Please retry or select another supported Gemini model."
    }
  }
  if (upstreamStatus === 404) {
    return {
      status: 404,
      code: "MODEL_NOT_AVAILABLE",
      sanitizedMessage: `Selected Gemini model '${modelId}' is unavailable or not enabled for your API project. Please select another supported Gemini model.`
    }
  }
  if (isRetryableGeminiHttpStatus(upstreamStatus)) {
    return {
      status: 502,
      code: "UPSTREAM_SERVICE_UNAVAILABLE",
      sanitizedMessage:
        "Google Gemini service is temporarily unavailable. Please try again shortly."
    }
  }
  return {
    status: 502,
    code: "UPSTREAM_API_ERROR",
    sanitizedMessage:
      "Google Gemini service is temporarily unavailable. Please try again shortly."
  }
}

/**
 * Resolves and clamps the Gemini copy-generation timeout within safe bounds.
 */
export function resolveGeminiTimeoutMs(overrideTimeoutMs?: number): number {
  let rawTimeout = overrideTimeoutMs

  if (rawTimeout === undefined && typeof process !== "undefined") {
    const envValue = process.env?.ADCRAFT_GEMINI_TIMEOUT_MS
    if (envValue !== undefined && envValue.trim() !== "") {
      const parsed = Number(envValue)
      if (Number.isFinite(parsed)) {
        rawTimeout = parsed
      }
    }
  }

  if (typeof rawTimeout !== "number" || !Number.isFinite(rawTimeout)) {
    return DEFAULT_GEMINI_TIMEOUT_MS
  }

  return Math.min(
    MAX_GEMINI_TIMEOUT_MS,
    Math.max(MIN_GEMINI_TIMEOUT_MS, Math.round(rawTimeout))
  )
}

export interface GeminiStreamMetrics {
  chunkCount: number
  eventCount: number
  thoughtPartCount: number
  textPartCount: number
  firstEventDurationMs?: number
  streamDurationMs: number
}

export interface GeminiParsedStreamResult {
  isSse: boolean
  rawCandidateText?: string
  blockReason?: string
  streamError?: {
    code?: number
    status?: string
    message?: string
  }
  hasMalformedPayload?: boolean
  malformedErrorType?: "SSE_EVENT_JSON" | "SSE_TRAILING_DATA" | "NON_SSE_JSON"
  metrics: GeminiStreamMetrics
}

function extractGeminiChunkSummary(payload: any): {
  textSegments: string[]
  thoughtPartCount: number
  textPartCount: number
  blockReason?: string
  error?: { code?: number; status?: string; message?: string }
} {
  if (payload && typeof payload === "object" && payload.error) {
    const errObj = payload.error
    return {
      textSegments: [],
      thoughtPartCount: 0,
      textPartCount: 0,
      error: {
        ...(typeof errObj?.code === "number" ? { code: errObj.code } : {}),
        ...(typeof errObj?.status === "string"
          ? { status: errObj.status }
          : {}),
        ...(typeof errObj?.message === "string"
          ? { message: errObj.message }
          : {})
      }
    }
  }

  const candidate = payload?.candidates?.[0]
  const blockReason: string | undefined =
    payload?.promptFeedback?.blockReason || candidate?.finishReason
  const parts = candidate?.content?.parts

  const textSegments: string[] = []
  let thoughtPartCount = 0
  let textPartCount = 0

  if (Array.isArray(parts)) {
    for (const part of parts) {
      if (part?.thought) {
        thoughtPartCount += 1
        continue
      }
      if (typeof part?.text === "string") {
        textPartCount += 1
        textSegments.push(part.text)
      }
    }
  }

  return {
    textSegments,
    thoughtPartCount,
    textPartCount,
    ...(typeof blockReason === "string" ? { blockReason } : {})
  }
}

/**
 * Stateful, Edge-compatible incremental parser for Gemini `:streamGenerateContent?alt=sse`.
 * Handles arbitrary chunk splits, CRLF/LF/CR endings, multi-event chunks,
 * multi-line data fields, thought parts, provider error events, and trailing EOF buffers.
 */
export function createGeminiSseParser(streamStartedAt = Date.now()) {
  let lineBuffer = ""
  let rawTextBuffer = ""
  let eventDataLines: string[] = []
  let sawSseDirective = false
  let chunkCount = 0
  let eventCount = 0
  let thoughtPartCount = 0
  let textPartCount = 0
  let firstEventDurationMs: number | undefined
  let lastBlockReason: string | undefined
  let streamError:
    | { code?: number; status?: string; message?: string }
    | undefined
  let malformedType: "SSE_EVENT_JSON" | "SSE_TRAILING_DATA" | undefined
  const textSegments: string[] = []

  const dispatchBufferedEvent = () => {
    if (eventDataLines.length === 0) {
      return
    }
    const payloadText = eventDataLines.join("\n")
    eventDataLines = []

    const trimmed = payloadText.trim()
    if (!trimmed || trimmed === "[DONE]") {
      return
    }

    eventCount += 1
    if (firstEventDurationMs === undefined) {
      firstEventDurationMs = Math.max(0, Date.now() - streamStartedAt)
    }

    let parsed: any
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      malformedType = "SSE_EVENT_JSON"
      return
    }

    const summary = extractGeminiChunkSummary(parsed)
    if (summary.error) {
      streamError = summary.error
      return
    }
    if (summary.blockReason) {
      lastBlockReason = summary.blockReason
    }
    thoughtPartCount += summary.thoughtPartCount
    textPartCount += summary.textPartCount
    if (summary.textSegments.length > 0) {
      textSegments.push(...summary.textSegments)
    }
  }

  const processLine = (line: string) => {
    if (line === "") {
      dispatchBufferedEvent()
      return
    }
    if (line.startsWith(":")) {
      sawSseDirective = true
      return
    }
    if (line.startsWith("data:")) {
      sawSseDirective = true
      const value = line.startsWith("data: ") ? line.slice(6) : line.slice(5)
      eventDataLines.push(value)
      return
    }
    if (
      line.startsWith("event:") ||
      line.startsWith("id:") ||
      line.startsWith("retry:")
    ) {
      sawSseDirective = true
    }
  }

  const consumeBufferedLines = (flush: boolean) => {
    let cursor = 0
    while (cursor < lineBuffer.length) {
      let newlineIdx = -1
      let newlineWidth = 1

      for (let i = cursor; i < lineBuffer.length; i++) {
        const ch = lineBuffer[i]
        if (ch === "\n") {
          newlineIdx = i
          newlineWidth = 1
          break
        }
        if (ch === "\r") {
          if (i === lineBuffer.length - 1) {
            if (!flush) {
              break
            }
            newlineIdx = i
            newlineWidth = 1
            break
          }
          newlineIdx = i
          newlineWidth = lineBuffer[i + 1] === "\n" ? 2 : 1
          break
        }
      }

      if (newlineIdx === -1) {
        break
      }

      const line = lineBuffer.slice(cursor, newlineIdx)
      cursor = newlineIdx + newlineWidth
      processLine(line)

      if (malformedType || streamError) {
        break
      }
    }

    lineBuffer = lineBuffer.slice(cursor)
  }

  return {
    pushText(chunkText: string, countChunk = true) {
      if (countChunk) {
        chunkCount += 1
      }
      if (!chunkText) return
      rawTextBuffer += chunkText
      lineBuffer += chunkText
      consumeBufferedLines(false)
    },

    finish(expectSse: boolean): GeminiParsedStreamResult {
      consumeBufferedLines(true)

      if (!malformedType && !streamError && lineBuffer.length > 0) {
        if (
          sawSseDirective ||
          expectSse ||
          /^(?:data:|event:|id:|retry:|:)/.test(lineBuffer)
        ) {
          processLine(lineBuffer)
          lineBuffer = ""
        }
      }

      if (!malformedType && !streamError && eventDataLines.length > 0) {
        dispatchBufferedEvent()
      }

      const streamDurationMs = Math.max(0, Date.now() - streamStartedAt)
      const baseMetrics: GeminiStreamMetrics = {
        chunkCount,
        eventCount,
        thoughtPartCount,
        textPartCount,
        ...(firstEventDurationMs !== undefined ? { firstEventDurationMs } : {}),
        streamDurationMs
      }

      if (streamError) {
        return {
          isSse: true,
          streamError,
          metrics: baseMetrics
        }
      }

      if (malformedType) {
        return {
          isSse: true,
          hasMalformedPayload: true,
          malformedErrorType: malformedType,
          metrics: baseMetrics
        }
      }

      if (sawSseDirective) {
        return {
          isSse: true,
          rawCandidateText: textSegments.join(""),
          ...(lastBlockReason ? { blockReason: lastBlockReason } : {}),
          metrics: baseMetrics
        }
      }

      if (expectSse) {
        return {
          isSse: true,
          hasMalformedPayload: rawTextBuffer.trim().length > 0,
          ...(rawTextBuffer.trim().length > 0
            ? { malformedErrorType: "SSE_TRAILING_DATA" as const }
            : {}),
          rawCandidateText: "",
          metrics: baseMetrics
        }
      }

      // Non-SSE response (e.g. legacy JSON fallback or mocked JSON payload)
      let parsedJson: any
      try {
        parsedJson = JSON.parse(rawTextBuffer)
      } catch {
        return {
          isSse: false,
          hasMalformedPayload: true,
          malformedErrorType: "NON_SSE_JSON",
          metrics: baseMetrics
        }
      }

      const summary = extractGeminiChunkSummary(parsedJson)
      if (summary.error) {
        return {
          isSse: false,
          streamError: summary.error,
          metrics: baseMetrics
        }
      }

      return {
        isSse: false,
        rawCandidateText: summary.textSegments.join(""),
        ...(summary.blockReason ? { blockReason: summary.blockReason } : {}),
        metrics: {
          ...baseMetrics,
          eventCount: 1,
          thoughtPartCount: summary.thoughtPartCount,
          textPartCount: summary.textPartCount
        }
      }
    },

    shouldStopEarly(): boolean {
      return Boolean(malformedType || streamError)
    }
  }
}

function decodeUtf8Fallback(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("utf-8")
  }
  let out = ""
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i])
  }
  return out
}

async function readAndParseSuccessStream(
  response: Response,
  signal: AbortSignal,
  streamStartedAt: number
): Promise<GeminiParsedStreamResult> {
  if (signal.aborted) {
    throw createAbortError()
  }

  const contentType =
    response.headers?.get?.("content-type")?.toLowerCase() || ""
  const expectSse = contentType.includes("text/event-stream")
  const parser = createGeminiSseParser(streamStartedAt)

  const bodyStream = response.body as ReadableStream<Uint8Array> | null | undefined
  if (!bodyStream || typeof bodyStream.getReader !== "function") {
    const rawText = await readResponseTextWithAbort(response, signal)
    parser.pushText(rawText, rawText.length > 0)
    return parser.finish(expectSse)
  }

  const reader = bodyStream.getReader()
  const decoder =
    typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8") : null

  let onAbortHandler: (() => void) | undefined
  const abortPromise = new Promise<never>((_resolve, reject) => {
    onAbortHandler = () => {
      Promise.resolve(reader.cancel()).catch(() => {})
      reject(createAbortError())
    }
    signal.addEventListener("abort", onAbortHandler, { once: true })
  })

  try {
    while (true) {
      if (signal.aborted) {
        throw createAbortError()
      }

      const { done, value } = await Promise.race([
        reader.read(),
        abortPromise
      ])

      if (done) {
        const trailingText = decoder ? decoder.decode() : ""
        if (trailingText) {
          parser.pushText(trailingText, false)
        }
        break
      }

      if (value) {
        const decoded =
          typeof value === "string"
            ? value
            : decoder
              ? decoder.decode(value, { stream: true })
              : decodeUtf8Fallback(value)
        parser.pushText(decoded, true)
        if (parser.shouldStopEarly()) {
          Promise.resolve(reader.cancel()).catch(() => {})
          break
        }
      }
    }

    return parser.finish(expectSse)
  } finally {
    if (onAbortHandler) {
      signal.removeEventListener("abort", onAbortHandler)
    }
    try {
      reader.releaseLock()
    } catch {
      // Lock may already be released after cancel/close
    }
  }
}

function createAbortError(message = "The operation was aborted."): Error {
  const err = new Error(message)
  err.name = "AbortError"
  return err
}

export function readResponseTextWithAbort(
  response: Response,
  signal: AbortSignal
): Promise<string> {
  const cancelBodySafely = () => {
    try {
      const body = (response as any)?.body
      if (body && typeof body.cancel === "function") {
        Promise.resolve(body.cancel()).catch(() => {})
      }
    } catch {
      // Ignore stream cancellation errors on locked or mocked responses
    }
  }

  if (signal.aborted) {
    cancelBodySafely()
    return Promise.reject(createAbortError())
  }

  return new Promise<string>((resolve, reject) => {
    let settled = false
    const onAbort = () => {
      if (settled) return
      settled = true
      cancelBodySafely()
      reject(createAbortError())
    }

    signal.addEventListener("abort", onAbort, { once: true })

    Promise.resolve(response.text()).then(
      text => {
        if (settled) return
        settled = true
        signal.removeEventListener("abort", onAbort)
        resolve(text)
      },
      err => {
        if (settled) return
        settled = true
        signal.removeEventListener("abort", onAbort)
        reject(err)
      }
    )
  })
}

export function createCorrelationId(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID()
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function sanitizeDiagnosticText(
  value: unknown,
  options?: {
    secrets?: string[]
    maxLength?: number
    stripUrls?: boolean
  }
): string | undefined {
  if (typeof value !== "string") return undefined
  let text = value.replace(/[\r\n\t]+/g, " ").trim()
  if (!text) return undefined

  for (const secret of options?.secrets || []) {
    if (secret && secret.trim().length >= 4) {
      text = text.split(secret.trim()).join("[REDACTED]")
    }
  }

  if (options?.stripUrls) {
    text = text.replace(/https?:\/\/[^\s]+/gi, "[REDACTED_URL]")
  } else {
    text = text.replace(
      /([?&](?:key|api_key|apikey|token|access_token)=)[^&\s]+/gi,
      "$1[REDACTED]"
    )
  }

  text = text
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/AIza[0-9A-Za-z\-_]{10,}/g, "[REDACTED_KEY]")
    .replace(
      /(x-goog-api-key|authorization|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi,
      "$1=[REDACTED]"
    )

  const maxLength = options?.maxLength ?? 150
  if (text.length > maxLength) {
    return `${text.slice(0, maxLength - 3)}...`
  }
  return text
}

export function extractSafeNetworkError(err: any, secretToRedact: string) {
  const errorName =
    typeof err?.name === "string" && err.name.trim() ? err.name : "Error"
  const errorMessage =
    sanitizeDiagnosticText(err?.message, {
      secrets: [secretToRedact],
      maxLength: 150,
      stripUrls: true
    }) || "Network error"

  const rawCause = err?.cause
  const nestedCause = rawCause?.cause
  const firstAggregateError = Array.isArray(rawCause?.errors)
    ? rawCause.errors[0]
    : undefined
  const causeWithCode =
    rawCause &&
    (rawCause.code || rawCause.errno !== undefined || rawCause.syscall)
      ? rawCause
      : nestedCause &&
          (nestedCause.code ||
            nestedCause.errno !== undefined ||
            nestedCause.syscall)
        ? nestedCause
        : firstAggregateError

  return {
    errorName,
    errorMessage,
    ...(typeof causeWithCode?.code === "string"
      ? { causeCode: causeWithCode.code }
      : {}),
    ...(typeof causeWithCode?.errno === "number" ||
    typeof causeWithCode?.errno === "string"
      ? { causeErrno: causeWithCode.errno }
      : {}),
    ...(typeof causeWithCode?.syscall === "string"
      ? { causeSyscall: causeWithCode.syscall }
      : {})
  }
}

export const DEFAULT_GEMINI_MAX_OUTPUT_TOKENS = 2048
export const GEMINI_THINKING_MAX_OUTPUT_TOKENS = 4096

/**
 * Resolves a bounded maxOutputTokens ceiling appropriate to each Gemini model family.
 * Models with active thinking overhead (`gemini-2.5-pro`, Gemini 3.x) receive extra
 * headroom so reasoning tokens do not truncate structured JSON output.
 */
export function resolveGeminiMaxOutputTokens(
  modelId: SupportedGeminiModel | string
): number {
  if (modelId === "gemini-2.5-pro" || modelId.startsWith("gemini-3")) {
    return GEMINI_THINKING_MAX_OUTPUT_TOKENS
  }
  return DEFAULT_GEMINI_MAX_OUTPUT_TOKENS
}

/**
 * Returns model-specific thinkingConfig compatible with each Gemini model family.
 * - Gemini 3.x: low thinkingLevel for fast structured JSON generation
 * - gemini-2.5-flash: thinkingBudget: 0 to disable thinking overhead
 * - gemini-2.5-pro and legacy 2.0 models: omitted safely
 */
export function resolveGeminiThinkingConfig(
  modelId: SupportedGeminiModel | string
): Record<string, unknown> | undefined {
  if (modelId.startsWith("gemini-3")) {
    return {
      thinkingLevel: "low"
    }
  }
  if (modelId === "gemini-2.5-flash") {
    return {
      thinkingBudget: 0
    }
  }
  return undefined
}

/**
 * Invokes Google Gemini to generate structured advertising copy.
 */
export async function generateAdvertisingCopy({
  request,
  apiKey,
  modelId = resolveDefaultGeminiModel(),
  fetchFn,
  requestId,
  timeoutMs
}: GenerateAdCopyParams): Promise<GeneratedAdCopy> {
  const correlationId = requestId || createCorrelationId()
  const startedAt = Date.now()
  const effectiveTimeoutMs = resolveGeminiTimeoutMs(timeoutMs)
  const timeoutSeconds = Math.max(1, Math.round(effectiveTimeoutMs / 1000))
  const cleanApiKey = typeof apiKey === "string" ? apiKey.trim() : ""
  let currentPhase: GeminiRequestPhase = "request_preparation"
  const diagnosticSecrets = [
    cleanApiKey,
    request.productDescription,
    request.productName
  ]
  const safeModelId = sanitizeDiagnosticText(modelId, {
    secrets: diagnosticSecrets,
    maxLength: 100,
    stripUrls: true
  })

  const buildGeminiDiagnostics = (opts: {
    failurePhase: GeminiRequestPhase
    attempt?: number
    headersDurationMs?: number
    streamDurationMs?: number
    upstreamStatus?: number
    providerErrorCode?: number | string
    rawProviderReason?: unknown
    finishReason?: string
  }): AdCopyErrorDiagnostics => {
    const safeReason =
      opts.rawProviderReason !== undefined
        ? sanitizeDiagnosticText(String(opts.rawProviderReason), {
            secrets: diagnosticSecrets,
            maxLength: 180,
            stripUrls: true
          })
        : undefined
    const safeFinishReason =
      typeof opts.finishReason === "string"
        ? sanitizeDiagnosticText(opts.finishReason, {
            secrets: diagnosticSecrets,
            maxLength: 64,
            stripUrls: true
          })
        : undefined
    const safeProviderErrorCode =
      typeof opts.providerErrorCode === "number"
        ? opts.providerErrorCode
        : typeof opts.providerErrorCode === "string"
          ? sanitizeDiagnosticText(opts.providerErrorCode, {
              secrets: diagnosticSecrets,
              maxLength: 64,
              stripUrls: true
            })
          : undefined
    const retryCount =
      typeof opts.attempt === "number" && opts.attempt >= 1
        ? opts.attempt - 1
        : undefined

    return {
      ...(safeModelId ? { modelId: safeModelId } : {}),
      timeoutMs: effectiveTimeoutMs,
      failurePhase: opts.failurePhase,
      ...(typeof opts.attempt === "number" ? { attempt: opts.attempt } : {}),
      ...(typeof retryCount === "number" ? { retryCount } : {}),
      ...(typeof opts.headersDurationMs === "number"
        ? { headersDurationMs: opts.headersDurationMs }
        : {}),
      ...(typeof opts.streamDurationMs === "number"
        ? { streamDurationMs: opts.streamDurationMs }
        : {}),
      ...(typeof opts.upstreamStatus === "number"
        ? { upstreamStatus: opts.upstreamStatus }
        : {}),
      ...(safeProviderErrorCode !== undefined
        ? { providerErrorCode: safeProviderErrorCode }
        : {}),
      ...(safeFinishReason ? { finishReason: safeFinishReason } : {}),
      ...(safeReason && safeReason !== "No details"
        ? { providerReason: safeReason }
        : {})
    }
  }

  const activeFetch =
    fetchFn ||
    (typeof fetch !== "undefined" ? fetch : (globalThis as any).fetch)

  if (!cleanApiKey) {
    throw new AdCopyGenerationError(
      "Google Gemini API Key not found. Please configure it in your profile settings or environment variables.",
      400,
      "MISSING_API_KEY",
      buildGeminiDiagnostics({
        failurePhase: "request_preparation",
        rawProviderReason: "Google Gemini API key is missing"
      })
    )
  }

  if (/[\r\n]/.test(cleanApiKey)) {
    throw new AdCopyGenerationError(
      "Google Gemini API Key format is invalid. Please remove line breaks in profile settings.",
      400,
      "INVALID_API_KEY_OR_REQUEST",
      buildGeminiDiagnostics({
        failurePhase: "request_preparation",
        rawProviderReason: "Gemini API key contains invalid line break characters"
      })
    )
  }

  if (!SUPPORTED_GEMINI_MODELS.includes(modelId as any)) {
    throw new AdCopyGenerationError(
      `Unsupported Gemini model '${modelId}'. Supported models are: ${SUPPORTED_GEMINI_MODELS.join(", ")}`,
      400,
      "INVALID_MODEL",
      buildGeminiDiagnostics({
        failurePhase: "request_preparation",
        rawProviderReason: "Unsupported Gemini model requested"
      })
    )
  }

  const systemInstruction = buildAdCopySystemInstruction()
  const userPrompt = buildAdCopyUserPrompt(request)

  const thinkingConfig = resolveGeminiThinkingConfig(modelId)
  const generationConfig: Record<string, any> = {
    temperature: 0.4,
    maxOutputTokens: resolveGeminiMaxOutputTokens(modelId),
    responseMimeType: "application/json",
    ...(thinkingConfig ? { thinkingConfig } : {})
  }

  const requestBody = {
    contents: [
      {
        role: "user",
        parts: [{ text: userPrompt }]
      }
    ],
    systemInstruction: {
      parts: [{ text: systemInstruction }]
    },
    generationConfig
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:streamGenerateContent?alt=sse`

  const deadlineAt = startedAt + effectiveTimeoutMs
  const controller = new AbortController()
  let timedOut = false
  const timeoutId = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, effectiveTimeoutMs)

  let response!: Response
  let successfulAttempt = 1
  let successfulHeadersDurationMs = 0
  let successfulAttemptDurationMs = 0
  let successfulStream!: GeminiParsedStreamResult

  try {
    for (let attempt = 1; attempt <= GEMINI_TOTAL_ATTEMPTS; attempt++) {
      const attemptStartedAt = Date.now()
      if (timedOut || controller.signal.aborted || attemptStartedAt >= deadlineAt) {
        currentPhase = attempt > 1 ? "retry" : "request_preparation"
        console.error("AdCraft Gemini timeout:", {
          requestId: correlationId,
          provider: GEMINI_PROVIDER_NAME,
          modelId,
          attempt,
          maxAttempts: GEMINI_TOTAL_ATTEMPTS,
          errorCategory: "TIMEOUT",
          upstreamStatus: null,
          mappedStatus: 504,
          durationMs: attemptStartedAt - startedAt,
          attemptDurationMs: 0,
          timeoutMs: effectiveTimeoutMs,
          phase: "preflight",
          failurePhase: currentPhase,
          errorName: "AbortError"
        })
        throw new AdCopyGenerationError(
          `Gemini API request timed out after ${timeoutSeconds} seconds. Please try again.`,
          504,
          "TIMEOUT",
          buildGeminiDiagnostics({
            failurePhase: currentPhase,
            attempt,
            rawProviderReason:
              attempt > 1
                ? "Timed out before starting retry attempt"
                : "Timed out during request preparation"
          })
        )
      }

      currentPhase = "fetch"
      try {
        response = await activeFetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": cleanApiKey
          },
          body: JSON.stringify(requestBody),
          signal: controller.signal
        })
      } catch (err: any) {
        const now = Date.now()
        const durationMs = now - startedAt
        const attemptDurationMs = now - attemptStartedAt
        if (timedOut || err?.name === "AbortError") {
          console.error("AdCraft Gemini timeout:", {
            requestId: correlationId,
            provider: GEMINI_PROVIDER_NAME,
            modelId,
            attempt,
            maxAttempts: GEMINI_TOTAL_ATTEMPTS,
            errorCategory: "TIMEOUT",
            upstreamStatus: null,
            mappedStatus: 504,
            durationMs,
            attemptDurationMs,
            timeoutMs: effectiveTimeoutMs,
            phase: "fetch",
            failurePhase: "fetch",
            errorName: typeof err?.name === "string" ? err.name : "AbortError"
          })
          throw new AdCopyGenerationError(
            `Gemini API request timed out after ${timeoutSeconds} seconds. Please try again.`,
            504,
            "TIMEOUT",
            buildGeminiDiagnostics({
              failurePhase: "fetch",
              attempt,
              rawProviderReason:
                "Timed out waiting for Gemini API response headers"
            })
          )
        }

        const networkMeta = extractSafeNetworkError(err, cleanApiKey)
        console.error("AdCraft Gemini network failure:", {
          requestId: correlationId,
          provider: GEMINI_PROVIDER_NAME,
          modelId,
          attempt,
          maxAttempts: GEMINI_TOTAL_ATTEMPTS,
          errorCategory: "UPSTREAM_NETWORK_ERROR",
          upstreamStatus: null,
          mappedStatus: 502,
          durationMs,
          attemptDurationMs,
          failurePhase: "fetch",
          ...networkMeta
        })

        throw new AdCopyGenerationError(
          `Failed to connect to Google Gemini API: ${networkMeta.errorMessage}`,
          502,
          "UPSTREAM_NETWORK_ERROR",
          buildGeminiDiagnostics({
            failurePhase: "fetch",
            attempt,
            providerErrorCode: networkMeta.causeCode,
            rawProviderReason: networkMeta.causeCode
              ? `${networkMeta.errorName} (${networkMeta.causeCode}): ${networkMeta.errorMessage}`
              : `${networkMeta.errorName}: ${networkMeta.errorMessage}`
          })
        )
      }

      const headersReceivedAt = Date.now()
      const headersDurationMs = Math.max(0, headersReceivedAt - attemptStartedAt)
      currentPhase = "response_headers"

      const handleUpstreamFailureOrRetry = async (failure: {
        upstreamStatus: number
        statusText?: string
        upstreamErrorStatus?: unknown
        rawProviderMessage?: unknown
        bodyDurationMs?: number
        streamMetrics?: GeminiStreamMetrics
        source: "http" | "sse_error"
      }) => {
        const { status, code, sanitizedMessage } = classifyUpstreamHttpError(
          failure.upstreamStatus,
          modelId,
          failure.rawProviderMessage
        )
        const sanitizedProviderMessage =
          sanitizeDiagnosticText(failure.rawProviderMessage, {
            secrets: diagnosticSecrets,
            maxLength: 200,
            stripUrls: true
          }) || "No details"

        const upstreamFailurePhase: GeminiRequestPhase =
          failure.source === "sse_error"
            ? "response_stream"
            : "response_headers"
        const upstreamErrorCode =
          typeof failure.upstreamErrorStatus === "string" ||
          typeof failure.upstreamErrorStatus === "number"
            ? failure.upstreamErrorStatus
            : undefined
        const safeReason =
          sanitizedProviderMessage !== "No details"
            ? sanitizedProviderMessage
            : failure.statusText

        const now = Date.now()
        const remainingBudgetMs = Math.max(0, deadlineAt - now)
        const isRetryableStatus = isRetryableGeminiHttpStatus(
          failure.upstreamStatus
        )
        const hasAttemptsRemaining = attempt < GEMINI_TOTAL_ATTEMPTS
        const retryDelayMs =
          isRetryableStatus && hasAttemptsRemaining
            ? calculateGeminiRetryDelayMs(attempt, remainingBudgetMs)
            : null
        const willRetry = retryDelayMs !== null

        console.error("Upstream Gemini API error encountered:", {
          requestId: correlationId,
          provider: GEMINI_PROVIDER_NAME,
          modelId,
          attempt,
          maxAttempts: GEMINI_TOTAL_ATTEMPTS,
          source: failure.source,
          willRetry,
          ...(willRetry ? { retryDelayMs } : {}),
          ...(!willRetry && isRetryableStatus && hasAttemptsRemaining
            ? { retrySkippedReason: "insufficient_budget" }
            : {}),
          remainingBudgetMs,
          errorCategory: code,
          upstreamStatus: failure.upstreamStatus,
          ...(failure.statusText !== undefined
            ? { statusText: failure.statusText }
            : {}),
          upstreamErrorStatus:
            typeof failure.upstreamErrorStatus === "string"
              ? failure.upstreamErrorStatus.slice(0, 64)
              : undefined,
          mappedStatus: status,
          durationMs: now - startedAt,
          attemptDurationMs: now - attemptStartedAt,
          headersDurationMs,
          ...(failure.bodyDurationMs !== undefined
            ? { bodyDurationMs: failure.bodyDurationMs }
            : {}),
          ...(failure.streamMetrics ? failure.streamMetrics : {}),
          failurePhase: upstreamFailurePhase,
          errorName: "UpstreamHttpError",
          code,
          providerMessage: sanitizedProviderMessage
        })

        if (!willRetry) {
          throw new AdCopyGenerationError(
            sanitizedMessage,
            status,
            code,
            buildGeminiDiagnostics({
              failurePhase: upstreamFailurePhase,
              attempt,
              headersDurationMs,
              ...(failure.streamMetrics?.streamDurationMs !== undefined
                ? { streamDurationMs: failure.streamMetrics.streamDurationMs }
                : {}),
              upstreamStatus: failure.upstreamStatus,
              providerErrorCode: upstreamErrorCode,
              rawProviderReason: safeReason
            })
          )
        }

        currentPhase = "retry"
        try {
          await sleepWithAbort(retryDelayMs, controller.signal)
        } catch (err: any) {
          const abortNow = Date.now()
          if (timedOut || err?.name === "AbortError") {
            console.error("AdCraft Gemini timeout:", {
              requestId: correlationId,
              provider: GEMINI_PROVIDER_NAME,
              modelId,
              attempt,
              maxAttempts: GEMINI_TOTAL_ATTEMPTS,
              errorCategory: "TIMEOUT",
              upstreamStatus: failure.upstreamStatus,
              mappedStatus: 504,
              durationMs: abortNow - startedAt,
              attemptDurationMs: abortNow - attemptStartedAt,
              headersDurationMs,
              timeoutMs: effectiveTimeoutMs,
              phase: "retry_backoff",
              failurePhase: "retry",
              errorName: typeof err?.name === "string" ? err.name : "AbortError"
            })
            throw new AdCopyGenerationError(
              `Gemini API request timed out after ${timeoutSeconds} seconds. Please try again.`,
              504,
              "TIMEOUT",
              buildGeminiDiagnostics({
                failurePhase: "retry",
                attempt,
                headersDurationMs,
                ...(failure.streamMetrics?.streamDurationMs !== undefined
                  ? { streamDurationMs: failure.streamMetrics.streamDurationMs }
                  : {}),
                upstreamStatus: failure.upstreamStatus,
                providerErrorCode: upstreamErrorCode,
                rawProviderReason: safeReason
                  ? `Timed out during retry backoff after upstream error: ${safeReason}`
                  : "Timed out during retry backoff"
              })
            )
          }
          throw err
        }
      }

      if (!response.ok) {
        currentPhase = "response_stream"
        let errorResponseText = ""
        try {
          errorResponseText = await readResponseTextWithAbort(
            response,
            controller.signal
          )
        } catch (err: any) {
          const now = Date.now()
          const durationMs = now - startedAt
          const attemptDurationMs = now - attemptStartedAt
          const bodyDurationMs = Math.max(0, now - headersReceivedAt)
          if (timedOut || err?.name === "AbortError") {
            console.error("AdCraft Gemini timeout:", {
              requestId: correlationId,
              provider: GEMINI_PROVIDER_NAME,
              modelId,
              attempt,
              maxAttempts: GEMINI_TOTAL_ATTEMPTS,
              errorCategory: "TIMEOUT",
              upstreamStatus: response?.status ?? null,
              mappedStatus: 504,
              durationMs,
              attemptDurationMs,
              headersDurationMs,
              bodyDurationMs,
              timeoutMs: effectiveTimeoutMs,
              phase: "response_body",
              failurePhase: "response_stream",
              errorName: typeof err?.name === "string" ? err.name : "AbortError"
            })
            throw new AdCopyGenerationError(
              `Gemini API request timed out after ${timeoutSeconds} seconds. Please try again.`,
              504,
              "TIMEOUT",
              buildGeminiDiagnostics({
                failurePhase: "response_stream",
                attempt,
                headersDurationMs,
                streamDurationMs: bodyDurationMs,
                upstreamStatus: response?.status,
                rawProviderReason:
                  "Timed out while reading Gemini error response body"
              })
            )
          }

          const networkMeta = extractSafeNetworkError(err, cleanApiKey)
          console.error("AdCraft Gemini response read failure:", {
            requestId: correlationId,
            provider: GEMINI_PROVIDER_NAME,
            modelId,
            attempt,
            maxAttempts: GEMINI_TOTAL_ATTEMPTS,
            errorCategory: "UPSTREAM_NETWORK_ERROR",
            upstreamStatus: response?.status ?? null,
            mappedStatus: 502,
            durationMs,
            attemptDurationMs,
            headersDurationMs,
            bodyDurationMs,
            failurePhase: "response_stream",
            ...networkMeta
          })

          throw new AdCopyGenerationError(
            `Failed to read response body from Google Gemini API: ${networkMeta.errorMessage}`,
            502,
            "UPSTREAM_NETWORK_ERROR",
            buildGeminiDiagnostics({
              failurePhase: "response_stream",
              attempt,
              headersDurationMs,
              streamDurationMs: bodyDurationMs,
              upstreamStatus: response?.status,
              providerErrorCode: networkMeta.causeCode,
              rawProviderReason: networkMeta.causeCode
                ? `${networkMeta.errorName} (${networkMeta.causeCode}): ${networkMeta.errorMessage}`
                : `${networkMeta.errorName}: ${networkMeta.errorMessage}`
            })
          )
        }

        const bodyDurationMs = Math.max(0, Date.now() - headersReceivedAt)
        let errorJson: any = null
        try {
          errorJson = JSON.parse(errorResponseText)
        } catch {
          errorJson = null
        }

        const errorNode = Array.isArray(errorJson)
          ? errorJson[0]?.error
          : errorJson?.error
        await handleUpstreamFailureOrRetry({
          upstreamStatus: response.status,
          statusText: response.statusText,
          upstreamErrorStatus: errorNode?.status,
          rawProviderMessage:
            errorNode?.message ??
            errorJson?.message ??
            (!errorJson && errorResponseText ? errorResponseText : undefined),
          bodyDurationMs,
          source: "http"
        })
        continue
      }

      currentPhase = "response_stream"
      let parsedStream: GeminiParsedStreamResult
      try {
        parsedStream = await readAndParseSuccessStream(
          response,
          controller.signal,
          headersReceivedAt
        )
      } catch (err: any) {
        const now = Date.now()
        const durationMs = now - startedAt
        const attemptDurationMs = now - attemptStartedAt
        const streamDurationMs = Math.max(0, now - headersReceivedAt)
        if (timedOut || err?.name === "AbortError") {
          console.error("AdCraft Gemini timeout:", {
            requestId: correlationId,
            provider: GEMINI_PROVIDER_NAME,
            modelId,
            attempt,
            maxAttempts: GEMINI_TOTAL_ATTEMPTS,
            errorCategory: "TIMEOUT",
            upstreamStatus: response?.status ?? null,
            mappedStatus: 504,
            durationMs,
            attemptDurationMs,
            headersDurationMs,
            streamDurationMs,
            timeoutMs: effectiveTimeoutMs,
            phase: "response_body",
            failurePhase: "response_stream",
            errorName: typeof err?.name === "string" ? err.name : "AbortError"
          })
          throw new AdCopyGenerationError(
            `Gemini API request timed out after ${timeoutSeconds} seconds. Please try again.`,
            504,
            "TIMEOUT",
            buildGeminiDiagnostics({
              failurePhase: "response_stream",
              attempt,
              headersDurationMs,
              streamDurationMs,
              upstreamStatus: response?.status,
              rawProviderReason: "Timed out while streaming Gemini response"
            })
          )
        }

        const networkMeta = extractSafeNetworkError(err, cleanApiKey)
        console.error("AdCraft Gemini response read failure:", {
          requestId: correlationId,
          provider: GEMINI_PROVIDER_NAME,
          modelId,
          attempt,
          maxAttempts: GEMINI_TOTAL_ATTEMPTS,
          errorCategory: "UPSTREAM_NETWORK_ERROR",
          upstreamStatus: response?.status ?? null,
          mappedStatus: 502,
          durationMs,
          attemptDurationMs,
          headersDurationMs,
          streamDurationMs,
          failurePhase: "response_stream",
          ...networkMeta
        })

        throw new AdCopyGenerationError(
          `Failed to read response body from Google Gemini API: ${networkMeta.errorMessage}`,
          502,
          "UPSTREAM_NETWORK_ERROR",
          buildGeminiDiagnostics({
            failurePhase: "response_stream",
            attempt,
            headersDurationMs,
            streamDurationMs,
            upstreamStatus: response?.status,
            providerErrorCode: networkMeta.causeCode,
            rawProviderReason: networkMeta.causeCode
              ? `${networkMeta.errorName} (${networkMeta.causeCode}): ${networkMeta.errorMessage}`
              : `${networkMeta.errorName}: ${networkMeta.errorMessage}`
          })
        )
      }

      if (parsedStream.streamError) {
        const upstreamErrStatus =
          typeof parsedStream.streamError.code === "number"
            ? parsedStream.streamError.code
            : 502
        await handleUpstreamFailureOrRetry({
          upstreamStatus: upstreamErrStatus,
          upstreamErrorStatus: parsedStream.streamError.status,
          rawProviderMessage: parsedStream.streamError.message,
          streamMetrics: parsedStream.metrics,
          source: "sse_error"
        })
        continue
      }

      successfulAttempt = attempt
      successfulHeadersDurationMs = headersDurationMs
      successfulAttemptDurationMs = Math.max(0, Date.now() - attemptStartedAt)
      successfulStream = parsedStream
      break
    }
  } finally {
    clearTimeout(timeoutId)
  }

  currentPhase = "response_parsing"
  const safeFinishReason = successfulStream.blockReason
    ? sanitizeDiagnosticText(String(successfulStream.blockReason), {
        secrets: diagnosticSecrets,
        maxLength: 64,
        stripUrls: true
      })
    : undefined

  if (successfulStream.hasMalformedPayload) {
    console.error("Gemini returned non-JSON response:", {
      requestId: correlationId,
      provider: GEMINI_PROVIDER_NAME,
      modelId,
      attempt: successfulAttempt,
      maxAttempts: GEMINI_TOTAL_ATTEMPTS,
      errorCategory: "MALFORMED_AI_RESPONSE",
      upstreamStatus: response.status,
      mappedStatus: 502,
      durationMs: Date.now() - startedAt,
      attemptDurationMs: successfulAttemptDurationMs,
      headersDurationMs: successfulHeadersDurationMs,
      ...successfulStream.metrics,
      streamMode: successfulStream.isSse ? "sse" : "json",
      malformedErrorType: successfulStream.malformedErrorType,
      ...(safeFinishReason ? { finishReason: safeFinishReason } : {}),
      failurePhase: "response_parsing",
      errorName: "MalformedResponseError",
      status: response.status
    })
    const baseMalformedReason =
      successfulStream.malformedErrorType === "SSE_EVENT_JSON"
        ? "Malformed SSE JSON event received from Gemini"
        : "Malformed streaming payload received from Gemini"
    throw new AdCopyGenerationError(
      "Gemini returned an invalid or unparseable response. Please try again.",
      502,
      "MALFORMED_AI_RESPONSE",
      buildGeminiDiagnostics({
        failurePhase: "response_parsing",
        attempt: successfulAttempt,
        headersDurationMs: successfulHeadersDurationMs,
        streamDurationMs: successfulStream.metrics.streamDurationMs,
        upstreamStatus: response.status,
        finishReason: safeFinishReason,
        rawProviderReason: safeFinishReason
          ? `${baseMalformedReason} (finish reason: ${safeFinishReason})`
          : baseMalformedReason
      })
    )
  }

  const rawCandidateText = successfulStream.rawCandidateText

  if (!rawCandidateText) {
    const safeBlockReason = safeFinishReason || "UNKNOWN"
    console.error("Gemini returned no content candidate:", {
      requestId: correlationId,
      provider: GEMINI_PROVIDER_NAME,
      modelId,
      attempt: successfulAttempt,
      maxAttempts: GEMINI_TOTAL_ATTEMPTS,
      errorCategory: "EMPTY_CANDIDATE",
      upstreamStatus: response.status,
      mappedStatus: 502,
      durationMs: Date.now() - startedAt,
      attemptDurationMs: successfulAttemptDurationMs,
      headersDurationMs: successfulHeadersDurationMs,
      ...successfulStream.metrics,
      streamMode: successfulStream.isSse ? "sse" : "json",
      failurePhase: "response_parsing",
      errorName: "EmptyCandidateError",
      blockReason: safeBlockReason
    })
    throw new AdCopyGenerationError(
      `Gemini returned no content. Finish reason: ${safeBlockReason}`,
      502,
      "EMPTY_CANDIDATE",
      buildGeminiDiagnostics({
        failurePhase: "response_parsing",
        attempt: successfulAttempt,
        headersDurationMs: successfulHeadersDurationMs,
        streamDurationMs: successfulStream.metrics.streamDurationMs,
        upstreamStatus: response.status,
        finishReason: safeBlockReason,
        rawProviderReason:
          safeBlockReason !== "UNKNOWN"
            ? `Model returned no content (finish reason: ${safeBlockReason})`
            : "Model returned no content candidate"
      })
    )
  }

  let parsed: any
  try {
    parsed = cleanAndParseGeminiJson(rawCandidateText)
  } catch (err: any) {
    const errCategory =
      err instanceof AdCopyGenerationError ? err.code : "MALFORMED_AI_RESPONSE"
    const mappedStatus =
      err instanceof AdCopyGenerationError ? err.status : 502
    const errMessage =
      err instanceof AdCopyGenerationError
        ? err.message
        : "Gemini returned an invalid or unparseable response. Please try again."
    console.error("AdCraft Gemini candidate JSON parse failed:", {
      requestId: correlationId,
      provider: GEMINI_PROVIDER_NAME,
      modelId,
      attempt: successfulAttempt,
      maxAttempts: GEMINI_TOTAL_ATTEMPTS,
      errorCategory: errCategory,
      upstreamStatus: response.status,
      mappedStatus,
      durationMs: Date.now() - startedAt,
      attemptDurationMs: successfulAttemptDurationMs,
      headersDurationMs: successfulHeadersDurationMs,
      ...successfulStream.metrics,
      streamMode: successfulStream.isSse ? "sse" : "json",
      ...(safeFinishReason ? { finishReason: safeFinishReason } : {}),
      failurePhase: "response_parsing",
      errorName:
        typeof err?.name === "string" ? err.name : "AdCopyGenerationError"
    })
    const baseParseReason =
      errCategory === "EMPTY_RESPONSE"
        ? "Empty candidate response received from Gemini"
        : "Gemini candidate text was not valid JSON"
    throw new AdCopyGenerationError(
      errMessage,
      mappedStatus,
      errCategory,
      buildGeminiDiagnostics({
        failurePhase: "response_parsing",
        attempt: successfulAttempt,
        headersDurationMs: successfulHeadersDurationMs,
        streamDurationMs: successfulStream.metrics.streamDurationMs,
        upstreamStatus: response.status,
        finishReason: safeFinishReason,
        rawProviderReason: safeFinishReason
          ? `${baseParseReason} (finish reason: ${safeFinishReason})`
          : baseParseReason
      })
    )
  }

  const validationResult = GeneratedAdCopySchema.safeParse(parsed)

  if (!validationResult.success) {
    const issueSummary = validationResult.error.issues
      .map(i => `${i.path.join(".")}: ${i.message}`)
      .join("; ")
    const failedFields = validationResult.error.issues.map(i => ({
      field: i.path.join(".") || "root",
      code: i.code
    }))
    console.error("Gemini output schema validation failed:", {
      requestId: correlationId,
      provider: GEMINI_PROVIDER_NAME,
      modelId,
      attempt: successfulAttempt,
      maxAttempts: GEMINI_TOTAL_ATTEMPTS,
      errorCategory: "SCHEMA_VALIDATION_ERROR",
      upstreamStatus: response.status,
      mappedStatus: 502,
      durationMs: Date.now() - startedAt,
      attemptDurationMs: successfulAttemptDurationMs,
      headersDurationMs: successfulHeadersDurationMs,
      ...successfulStream.metrics,
      streamMode: successfulStream.isSse ? "sse" : "json",
      ...(safeFinishReason ? { finishReason: safeFinishReason } : {}),
      failurePhase: "response_parsing",
      errorName: "ZodValidationError",
      issueCount: failedFields.length,
      failedFields
    })
    const baseSchemaReason = `Schema validation failed (${failedFields.length} issue${failedFields.length === 1 ? "" : "s"})`
    throw new AdCopyGenerationError(
      `Gemini response failed ad copy schema validation: ${issueSummary}`,
      502,
      "SCHEMA_VALIDATION_ERROR",
      buildGeminiDiagnostics({
        failurePhase: "response_parsing",
        attempt: successfulAttempt,
        headersDurationMs: successfulHeadersDurationMs,
        streamDurationMs: successfulStream.metrics.streamDurationMs,
        upstreamStatus: response.status,
        finishReason: safeFinishReason,
        rawProviderReason: safeFinishReason
          ? `${baseSchemaReason}; finish reason: ${safeFinishReason}`
          : baseSchemaReason
      })
    )
  }

  currentPhase = "completed"

  console.info("AdCraft Gemini copy completed:", {
    requestId: correlationId,
    provider: GEMINI_PROVIDER_NAME,
    modelId,
    attempt: successfulAttempt,
    maxAttempts: GEMINI_TOTAL_ATTEMPTS,
    upstreamStatus: response.status,
    mappedStatus: 200,
    durationMs: Date.now() - startedAt,
    attemptDurationMs: successfulAttemptDurationMs,
    headersDurationMs: successfulHeadersDurationMs,
    ...successfulStream.metrics,
    streamMode: successfulStream.isSse ? "sse" : "json",
    phase: currentPhase
  })

  return validationResult.data
}
