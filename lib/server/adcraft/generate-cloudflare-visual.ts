import {
  AdVisualGenerationError,
  VISUAL_UPSTREAM_TIMEOUT_MS,
  executeBoundedVisualFetch,
  isMalformedCredentialString,
  normalizeCredentialString
} from "@/lib/server/adcraft/generate-ad-visual"
import {
  AD_FORMAT_CLOUDFLARE_FLUX_MAP,
  AdFormatName,
  AdVisualGenerationRequest,
  CLOUDFLARE_FLUX_DIMENSION_STEP,
  CLOUDFLARE_FLUX_MAX_DIMENSION,
  CLOUDFLARE_FLUX_MAX_PIXELS,
  CLOUDFLARE_FLUX_MIN_DIMENSION,
  GeneratedAdVisual,
  GeneratedAdVisualSchema,
  SUPPORTED_CLOUDFLARE_MODELS,
  SupportedCloudflareModel
} from "@/types/adcraft"

const CLOUDFLARE_ACCOUNT_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/
const BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/
const DATA_URI_IMAGE_REGEX = /^data:image\/([a-z0-9+.-]+);base64,(.*)$/i
const SUPPORTED_RASTER_SUBTYPES = new Set(["png", "jpeg", "jpg", "webp"])

export type DetectedRasterFormat = "png" | "jpeg" | "webp"

export interface CloudflareVisualDimensions {
  width: number
  height: number
  aspectRatio: string
}

/**
 * Validates Cloudflare width/height constraints for FLUX.2 [klein] 9B:
 * - Positive integers
 * - Within [256, 1920]
 * - Multiples of 16
 * - Total area <= 1 MP (1,048,576 px) to stay cost-conscious
 */
export function validateCloudflareDimensions(
  width: number,
  height: number
): CloudflareVisualDimensions & { width: number; height: number } {
  if (!Number.isInteger(width) || !Number.isInteger(height)) {
    throw new AdVisualGenerationError(
      "Cloudflare image width and height must be whole integers.",
      400,
      "INVALID_DIMENSIONS"
    )
  }

  if (
    width < CLOUDFLARE_FLUX_MIN_DIMENSION ||
    width > CLOUDFLARE_FLUX_MAX_DIMENSION ||
    height < CLOUDFLARE_FLUX_MIN_DIMENSION ||
    height > CLOUDFLARE_FLUX_MAX_DIMENSION
  ) {
    throw new AdVisualGenerationError(
      `Cloudflare image dimensions must be between ${CLOUDFLARE_FLUX_MIN_DIMENSION} and ${CLOUDFLARE_FLUX_MAX_DIMENSION} pixels.`,
      400,
      "INVALID_DIMENSIONS"
    )
  }

  if (
    width % CLOUDFLARE_FLUX_DIMENSION_STEP !== 0 ||
    height % CLOUDFLARE_FLUX_DIMENSION_STEP !== 0
  ) {
    throw new AdVisualGenerationError(
      `Cloudflare image width and height must be multiples of ${CLOUDFLARE_FLUX_DIMENSION_STEP}.`,
      400,
      "INVALID_DIMENSIONS"
    )
  }

  if (width * height > CLOUDFLARE_FLUX_MAX_PIXELS) {
    throw new AdVisualGenerationError(
      `Cloudflare image resolution cannot exceed ${CLOUDFLARE_FLUX_MAX_PIXELS} total pixels (1 MP limit).`,
      400,
      "INVALID_DIMENSIONS"
    )
  }

  return {
    width,
    height,
    aspectRatio: `${width}:${height}`
  }
}

/**
 * Maps an AdCraft creative format to cost-conscious Cloudflare FLUX.2 Klein 9B dimensions.
 */
export function mapAdFormatToCloudflareDimensions(
  format: AdFormatName
): CloudflareVisualDimensions {
  const mapped =
    AD_FORMAT_CLOUDFLARE_FLUX_MAP[format] || AD_FORMAT_CLOUDFLARE_FLUX_MAP.square
  validateCloudflareDimensions(mapped.width, mapped.height)
  return mapped
}

/**
 * Resolves the official Cloudflare Workers AI REST endpoint for the selected model.
 */
export function resolveCloudflareEndpoint(
  accountId: string,
  modelId: SupportedCloudflareModel = "@cf/black-forest-labs/flux-2-klein-9b"
): string {
  const cleanAccountId = (accountId || "").trim()
  if (!CLOUDFLARE_ACCOUNT_ID_REGEX.test(cleanAccountId)) {
    throw new AdVisualGenerationError(
      "Cloudflare Workers AI account configuration is invalid.",
      400,
      "INVALID_CONFIGURATION"
    )
  }

  if (!SUPPORTED_CLOUDFLARE_MODELS.includes(modelId)) {
    throw new AdVisualGenerationError(
      `Unsupported Cloudflare visual model '${modelId}'.`,
      400,
      "INVALID_MODEL"
    )
  }

  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cleanAccountId)}/ai/run/${modelId}`
}

/**
 * Edge-compatible conversion from Uint8Array to standard Base64 without Node Buffer.
 */
export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x4000
  let binary = ""
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...chunk)
  }
  return btoa(binary)
}

/**
 * Edge-compatible Base64 decode to raw bytes with structural validation.
 */
function base64ToBytes(cleanBase64: string): Uint8Array {
  let binary: string
  try {
    binary = atob(cleanBase64)
  } catch {
    throw new AdVisualGenerationError(
      "Cloudflare Workers AI returned malformed Base64 image data.",
      502,
      "MALFORMED_IMAGE_PAYLOAD"
    )
  }

  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

/**
 * Detects actual raster format from decoded binary file signatures.
 * Rejects SVG/XML markup and unsupported binary types regardless of metadata headers.
 */
export function detectRasterFormatFromBytes(bytes: Uint8Array): DetectedRasterFormat {
  if (bytes.length < 4) {
    throw new AdVisualGenerationError(
      "Cloudflare Workers AI returned an incomplete or corrupted image payload.",
      502,
      "MALFORMED_IMAGE_PAYLOAD"
    )
  }

  // Reject SVG / XML / HTML markup explicitly (skip optional UTF-8 BOM & leading whitespace)
  const previewLen = Math.min(bytes.length, 64)
  let preview = ""
  for (let i = 0; i < previewLen; i++) {
    preview += String.fromCharCode(bytes[i])
  }
  const normalizedPrefix = preview.replace(/^\uFEFF/, "").trimStart().toLowerCase()
  if (
    normalizedPrefix.startsWith("<svg") ||
    normalizedPrefix.startsWith("<?xml") ||
    normalizedPrefix.startsWith("<!doctype") ||
    normalizedPrefix.startsWith("<html")
  ) {
    throw new AdVisualGenerationError(
      "Cloudflare Workers AI returned an unsupported vector or markup format.",
      502,
      "UNSUPPORTED_IMAGE_FORMAT"
    )
  }

  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png"
  }

  // JPEG signature: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg"
  }

  // WebP signature: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp"
  }

  throw new AdVisualGenerationError(
    "Cloudflare Workers AI returned an unsupported or unrecognized image format.",
    502,
    "UNSUPPORTED_IMAGE_FORMAT"
  )
}

/**
 * Normalizes and validates raw Base64 or data:image/...;base64,... payloads using binary signatures.
 */
export function normalizeCloudflareImagePayload(rawImage: string): {
  base64: string
  dataUrl: string
  format: DetectedRasterFormat
} {
  if (typeof rawImage !== "string" || rawImage.trim() === "") {
    throw new AdVisualGenerationError(
      "Cloudflare Workers AI returned an empty image result.",
      502,
      "EMPTY_IMAGE_RESPONSE"
    )
  }

  let candidateBase64 = rawImage.trim()

  if (candidateBase64.toLowerCase().startsWith("data:")) {
    const match = DATA_URI_IMAGE_REGEX.exec(candidateBase64)
    if (!match) {
      throw new AdVisualGenerationError(
        "Cloudflare Workers AI returned a malformed image data URI.",
        502,
        "UNSUPPORTED_IMAGE_FORMAT"
      )
    }

    const declaredSubtype = match[1].toLowerCase()
    if (!SUPPORTED_RASTER_SUBTYPES.has(declaredSubtype)) {
      throw new AdVisualGenerationError(
        "Cloudflare Workers AI returned an unsupported image MIME type.",
        502,
        "UNSUPPORTED_IMAGE_FORMAT"
      )
    }

    candidateBase64 = match[2]
  }

  const cleanBase64 = candidateBase64.replace(/\s+/g, "")
  if (
    cleanBase64 === "" ||
    cleanBase64.length % 4 !== 0 ||
    !BASE64_REGEX.test(cleanBase64)
  ) {
    throw new AdVisualGenerationError(
      "Cloudflare Workers AI returned malformed Base64 image data.",
      502,
      "MALFORMED_IMAGE_PAYLOAD"
    )
  }

  const decodedBytes = base64ToBytes(cleanBase64)
  const detectedFormat = detectRasterFormatFromBytes(decodedBytes)

  return {
    base64: cleanBase64,
    dataUrl: `data:image/${detectedFormat};base64,${cleanBase64}`,
    format: detectedFormat
  }
}

function classifyCloudflareUpstreamError(
  httpStatus: number,
  data: any,
  statusText: string
): { status: number; code: string; message: string; errorSummary: string } {
  const firstErr = Array.isArray(data?.errors) ? data.errors[0] : null
  const errCode = typeof firstErr?.code === "number" ? firstErr.code : undefined
  const rawDetails =
    (typeof firstErr?.message === "string" && firstErr.message) ||
    (typeof data?.error === "string" && data.error) ||
    statusText ||
    "Unknown upstream error"
  const lower = rawDetails.toLowerCase()

  const isClientParameterStatus =
    httpStatus === 400 || httpStatus === 404 || httpStatus === 422

  const isQuotaOrRate =
    httpStatus === 429 ||
    httpStatus === 402 ||
    errCode === 3036 ||
    errCode === 4006 ||
    lower.includes("neuron") ||
    (!isClientParameterStatus &&
      (lower.includes("rate limit") ||
        lower.includes("quota") ||
        lower.includes("limit exceeded") ||
        lower.includes("insufficient")))

  if (isQuotaOrRate) {
    return {
      status: 429,
      code: "RATE_LIMIT_OR_CREDITS_EXHAUSTED",
      message:
        "Cloudflare Workers AI rate limit reached or free daily Neuron quota exhausted. Please try again later.",
      errorSummary: errCode ? `cf_code:${errCode}` : "rate_or_quota"
    }
  }

  if (httpStatus === 408 || httpStatus === 504) {
    return {
      status: 504,
      code: "TIMEOUT",
      message: "Cloudflare Workers AI request timed out. Please try again.",
      errorSummary: errCode ? `cf_code:${errCode}` : `http_${httpStatus}`
    }
  }

  if (httpStatus === 401 || httpStatus === 403) {
    return {
      status: 400,
      code: "INVALID_API_KEY_OR_REQUEST",
      message:
        "Cloudflare Workers AI authentication failed. Please verify your server Cloudflare credentials.",
      errorSummary: errCode ? `cf_code:${errCode}` : `http_${httpStatus}`
    }
  }

  if (httpStatus === 400 || httpStatus === 404 || httpStatus === 422) {
    return {
      status: 400,
      code:
        httpStatus === 404
          ? "UPSTREAM_MODEL_UNAVAILABLE"
          : /api[_ ]?key|unauthorized|authentication|invalid token/.test(lower)
            ? "INVALID_API_KEY_OR_REQUEST"
            : "INVALID_REQUEST",
      message:
        httpStatus === 404
          ? "Selected Cloudflare Workers AI model endpoint is unavailable. Please try again shortly."
          : "Invalid Cloudflare Workers AI image generation request. Please check your prompt and format settings.",
      errorSummary: errCode ? `cf_code:${errCode}` : `http_${httpStatus}`
    }
  }

  if (httpStatus >= 500) {
    return {
      status: 502,
      code: "UPSTREAM_SERVICE_UNAVAILABLE",
      message:
        "Cloudflare Workers AI service is temporarily unavailable. Please try again shortly.",
      errorSummary: errCode ? `cf_code:${errCode}` : `http_${httpStatus}`
    }
  }

  return {
    status: 502,
    code: "UPSTREAM_API_ERROR",
    message:
      "Cloudflare Workers AI failed to process the image generation request. Please try again.",
    errorSummary: errCode ? `cf_code:${errCode}` : `http_${httpStatus || "unknown"}`
  }
}

export interface GenerateCloudflareVisualParams {
  request: AdVisualGenerationRequest
  accountId: string
  apiToken: string
  modelId?: SupportedCloudflareModel | string
  fetchFn?: typeof fetch
  timeoutMs?: number
  requestId?: string
}

/**
 * Invokes Cloudflare Workers AI (@cf/black-forest-labs/flux-2-klein-9b) using
 * multipart/form-data (prompt, width, height) and validates raster output via image signatures.
 */
export async function generateCloudflareVisual({
  request,
  accountId,
  apiToken,
  modelId = "@cf/black-forest-labs/flux-2-klein-9b",
  fetchFn,
  timeoutMs = VISUAL_UPSTREAM_TIMEOUT_MS,
  requestId
}: GenerateCloudflareVisualParams): Promise<GeneratedAdVisual> {
  const cleanAccountId = normalizeCredentialString(accountId)
  const cleanToken = normalizeCredentialString(apiToken)

  if (!cleanAccountId || !cleanToken) {
    throw new AdVisualGenerationError(
      "Cloudflare Workers AI credentials are not configured on the server.",
      400,
      "MISSING_API_KEY",
      { requestId }
    )
  }

  if (isMalformedCredentialString(cleanToken)) {
    throw new AdVisualGenerationError(
      "Cloudflare Workers AI token format is invalid. Please verify your server Cloudflare credentials.",
      400,
      "INVALID_API_KEY_OR_REQUEST",
      { requestId }
    )
  }

  if (!SUPPORTED_CLOUDFLARE_MODELS.includes(modelId as SupportedCloudflareModel)) {
    throw new AdVisualGenerationError(
      `Unsupported Cloudflare model '${modelId}'. Supported models are: ${SUPPORTED_CLOUDFLARE_MODELS.join(", ")}`,
      400,
      "INVALID_MODEL",
      { requestId }
    )
  }

  const endpoint = resolveCloudflareEndpoint(
    cleanAccountId,
    modelId as SupportedCloudflareModel
  )
  const dimensions = mapAdFormatToCloudflareDimensions(request.format || "square")

  // Documented FLUX.2 Klein 9B multipart fields: prompt, width, height
  // (No native negative_prompt, seed, or steps fields are sent.)
  const formData = new FormData()
  formData.append("prompt", request.backgroundPrompt)
  formData.append("width", String(dimensions.width))
  formData.append("height", String(dimensions.height))

  const { response, arrayBuffer, parsedJson } = await executeBoundedVisualFetch({
    fetchFn,
    url: endpoint,
    init: {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cleanToken}`
      },
      body: formData
    },
    timeoutMs,
    providerLabel: "Cloudflare Workers AI",
    readBodyAs: "cloudflare",
    secretsToRedact: [cleanAccountId, cleanToken],
    requestId
  })

  // Handle non-2xx upstream responses safely without logging secrets or tokens
  if (!response.ok) {
    const classified = classifyCloudflareUpstreamError(
      response.status,
      parsedJson,
      response.statusText || ""
    )

    console.error("Upstream Cloudflare Workers AI error:", {
      ...(requestId ? { requestId } : {}),
      modelId,
      status: response.status,
      code: classified.code,
      summary: classified.errorSummary
    })

    throw new AdVisualGenerationError(
      classified.message,
      classified.status,
      classified.code,
      { requestId, upstreamStatus: response.status }
    )
  }

  // Handle direct binary image responses if upstream returns image/*
  if (arrayBuffer !== undefined) {
    const bytes = new Uint8Array(arrayBuffer)
    const detectedFormat = detectRasterFormatFromBytes(bytes)
    const base64 = bytesToBase64(bytes)

    const generatedVisual: GeneratedAdVisual = {
      base64,
      dataUrl: `data:image/${detectedFormat};base64,${base64}`,
      format: detectedFormat,
      aspectRatio: dimensions.aspectRatio,
      finishReason: "SUCCESS",
      width: dimensions.width,
      height: dimensions.height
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

  // Default Cloudflare Workers AI JSON envelope: { result: { image }, success, errors, messages }
  const data = parsedJson

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    console.error("Cloudflare returned non-JSON or invalid object response:", {
      ...(requestId ? { requestId } : {}),
      modelId,
      status: response.status
    })
    throw new AdVisualGenerationError(
      "Cloudflare Workers AI returned an invalid or unparseable response. Please try again.",
      502,
      "MALFORMED_AI_RESPONSE",
      { requestId, upstreamStatus: response.status }
    )
  }

  if (
    data.success === false ||
    (Array.isArray(data.errors) && data.errors.length > 0)
  ) {
    const classified = classifyCloudflareUpstreamError(
      response.status,
      data,
      "Generation rejected"
    )
    console.error("Cloudflare returned generation failure payload:", {
      ...(requestId ? { requestId } : {}),
      modelId,
      code: classified.code,
      summary: classified.errorSummary
    })
    throw new AdVisualGenerationError(
      classified.status === 429
        ? classified.message
        : "Cloudflare Workers AI was unable to generate the image. Please try a different prompt.",
      classified.status === 429 ? 429 : 502,
      classified.status === 429 ? classified.code : "GENERATION_REJECTED",
      { requestId, upstreamStatus: response.status }
    )
  }

  const rawImage = data?.result?.image
  const normalized = normalizeCloudflareImagePayload(rawImage)

  const generatedVisual: GeneratedAdVisual = {
    base64: normalized.base64,
    dataUrl: normalized.dataUrl,
    format: normalized.format,
    aspectRatio: dimensions.aspectRatio,
    finishReason: "SUCCESS",
    width: dimensions.width,
    height: dimensions.height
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
