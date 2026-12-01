export const MIN_IMAGE_DIMENSION = 32
export const MAX_IMAGE_DIMENSION = 8192

export interface ExtractedImageMetadata {
  width: number
  height: number
  mimeType: "image/png" | "image/jpeg" | "image/webp"
  hasAlpha: boolean
}

function decodeBase64Prefix(base64Payload: string, maxBytes = 65536): Uint8Array | null {
  try {
    const clean = base64Payload.replace(/\s+/g, "")
    if (!clean) return null
    const maxChars = Math.min(clean.length, Math.ceil(maxBytes / 3) * 4)
    const slice = clean.slice(0, maxChars - (maxChars % 4 || 0) || clean.length)

    if (typeof atob === "function") {
      const bin = atob(slice)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i)
      }
      return bytes
    }

    if (typeof Buffer !== "undefined") {
      return new Uint8Array(Buffer.from(slice, "base64"))
    }

    return null
  } catch {
    return null
  }
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  if (start + length > bytes.length) return ""
  let out = ""
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[start + i])
  }
  return out
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  )
}

function parsePngMetadata(bytes: Uint8Array): ExtractedImageMetadata | null {
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length < 26 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a
  ) {
    return null
  }

  if (readAscii(bytes, 12, 4) !== "IHDR") {
    return null
  }

  const width = readUint32BE(bytes, 16)
  const height = readUint32BE(bytes, 20)
  const colorType = bytes[25]
  // Color types 4 (grayscale + alpha) and 6 (RGBA) include an alpha channel
  let hasAlpha = colorType === 4 || colorType === 6

  // Indexed or RGB/Grayscale PNGs can also carry a tRNS transparency chunk
  if (!hasAlpha) {
    let offset = 8
    while (offset + 8 <= bytes.length) {
      const chunkLen = readUint32BE(bytes, offset)
      const chunkType = readAscii(bytes, offset + 4, 4)
      if (chunkType === "tRNS") {
        hasAlpha = true
        break
      }
      if (chunkType === "IDAT" || chunkType === "IEND") {
        break
      }
      const next = offset + 12 + chunkLen
      if (next <= offset) break
      offset = next
    }
  }

  return {
    width,
    height,
    mimeType: "image/png",
    hasAlpha
  }
}

function parseWebpMetadata(bytes: Uint8Array): ExtractedImageMetadata | null {
  if (
    bytes.length < 21 ||
    readAscii(bytes, 0, 4) !== "RIFF" ||
    readAscii(bytes, 8, 4) !== "WEBP"
  ) {
    return null
  }

  const chunk = readAscii(bytes, 12, 4)

  if (chunk === "VP8 " && bytes.length >= 30) {
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) {
      return null
    }
    const width = (bytes[26] | (bytes[27] << 8)) & 0x3fff
    const height = (bytes[28] | (bytes[29] << 8)) & 0x3fff
    return { width, height, mimeType: "image/webp", hasAlpha: false }
  }

  if (chunk === "VP8L" && bytes.length >= 25) {
    if (bytes[20] !== 0x2f) return null
    const bits =
      bytes[21] |
      (bytes[22] << 8) |
      (bytes[23] << 16) |
      (bytes[24] << 24)
    const width = (bits & 0x3fff) + 1
    const height = ((bits >> 14) & 0x3fff) + 1
    const hasAlpha = Boolean((bits >> 28) & 1)
    return { width, height, mimeType: "image/webp", hasAlpha }
  }

  if (chunk === "VP8X" && bytes.length >= 30) {
    const flags = bytes[20]
    const hasAlpha = Boolean(flags & 0x10)
    const width = (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)) + 1
    const height = (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) + 1
    return { width, height, mimeType: "image/webp", hasAlpha }
  }

  return null
}

function parseJpegMetadata(bytes: Uint8Array): ExtractedImageMetadata | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null
  }

  let offset = 2
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++
      continue
    }
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset++
    }
    if (offset >= bytes.length) break

    const marker = bytes[offset++]
    if (marker === 0xd9 || marker === 0xda) break
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01 || marker === 0x00) {
      continue
    }

    if (offset + 2 > bytes.length) break
    const segLen = (bytes[offset] << 8) | bytes[offset + 1]
    if (segLen < 2) break

    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)

    if (isSof && offset + 7 <= bytes.length) {
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4]
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6]
      return { width, height, mimeType: "image/jpeg", hasAlpha: false }
    }

    if (offset + segLen > bytes.length) break
    offset += segLen
  }

  return null
}

function isDisallowedBinarySignature(bytes: Uint8Array): boolean {
  const head4 = readAscii(bytes, 0, Math.min(4, bytes.length))
  const head5 = readAscii(bytes, 0, Math.min(5, bytes.length)).toLowerCase()
  return (
    head4 === "GIF8" ||
    head4 === "%PDF" ||
    head5.startsWith("<svg") ||
    head5.startsWith("<?xml") ||
    (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) // BMP
  )
}

/**
 * Extracts image dimensions and transparency capability from PNG/WebP/JPEG Data URLs
 * using pure binary header parsing. Returns null if the input is not a parseable header.
 */
export function extractImageMetadataFromDataUrl(
  dataUrl: string
): ExtractedImageMetadata | null {
  if (typeof dataUrl !== "string") return null
  const match = dataUrl
    .trim()
    .match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i)
  if (!match) return null

  const bytes = decodeBase64Prefix(match[2])
  if (!bytes || bytes.length < 4) return null

  return (
    parsePngMetadata(bytes) ??
    parseWebpMetadata(bytes) ??
    parseJpegMetadata(bytes)
  )
}

/**
 * Detects whether a data URL carries an explicitly disallowed spoofed signature (e.g. GIF/SVG/PDF).
 */
export function hasDisallowedImagePayload(dataUrl: string): boolean {
  if (typeof dataUrl !== "string") return false
  const match = dataUrl
    .trim()
    .match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i)
  if (!match) return false
  const bytes = decodeBase64Prefix(match[2], 64)
  if (!bytes || bytes.length < 4) return false
  return isDisallowedBinarySignature(bytes)
}

/**
 * Validates pixel dimensions against safe commercial boundaries.
 */
export function validateImageDimensions(
  width: number,
  height: number
): { valid: boolean; error?: string } {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return {
      valid: false,
      error: "Image has invalid or unreadable pixel dimensions."
    }
  }

  if (width < MIN_IMAGE_DIMENSION || height < MIN_IMAGE_DIMENSION) {
    return {
      valid: false,
      error: `Image dimensions (${width}×${height} px) are too small. Minimum supported size is ${MIN_IMAGE_DIMENSION}×${MIN_IMAGE_DIMENSION} px.`
    }
  }

  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    return {
      valid: false,
      error: `Image dimensions (${width}×${height} px) exceed the maximum supported size of ${MAX_IMAGE_DIMENSION}×${MAX_IMAGE_DIMENSION} px.`
    }
  }

  return { valid: true }
}

/**
 * Probes an image data URL in real browser environments to confirm decodability and natural dimensions.
 * In jsdom (where Image never fires load/error), skips DOM probing safely unless Image is mocked.
 */
export function probeImageInBrowser(
  dataUrl: string
): Promise<{ width: number; height: number } | null> {
  if (typeof window === "undefined" || typeof Image === "undefined") {
    return Promise.resolve(null)
  }

  const isJsdom =
    typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent || "")
  const isNativeJsdomImage =
    isJsdom && String(Image).includes("[native code]") === false &&
    Image.name === "HTMLImageElement"

  if (isJsdom && isNativeJsdomImage) {
    return Promise.resolve(null)
  }

  // Also guard standard jsdom HTMLImageElement where Image === window.HTMLImageElement
  if (
    isJsdom &&
    typeof HTMLImageElement !== "undefined" &&
    Image.prototype instanceof HTMLElement
  ) {
    return Promise.resolve(null)
  }

  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width || 0,
        height: img.naturalHeight || img.height || 0
      })
    }
    img.onerror = () => {
      reject(new Error("Failed to decode image file. Please choose a valid PNG, JPEG, or WebP image."))
    }
    img.src = dataUrl
  })
}
