import {
  AD_FORMATS,
  AdCompositionError,
  AdCompositionInput,
  AdCompositionInputSchema,
  AdCompositionOutput,
  AdComputedLayout,
  TextRegionLayout
} from "@/types/adcraft"
import { calculateAdLayout } from "./ad-layout-engine"

function parseRgbChannels(hex?: string): { r: number; g: number; b: number } {
  if (!hex) return { r: 0, g: 0, b: 0 }
  const clean = hex.replace("#", "").trim()
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map(ch => ch + ch)
          .join("")
      : clean
  if (full.length !== 6) return { r: 0, g: 0, b: 0 }
  const r = parseInt(full.slice(0, 2), 16)
  const g = parseInt(full.slice(2, 4), 16)
  const b = parseInt(full.slice(4, 6), 16)
  if ([r, g, b].some(Number.isNaN)) return { r: 0, g: 0, b: 0 }
  return { r, g, b }
}

function getAlignedTextX(region: TextRegionLayout): number {
  if (region.align === "center") {
    return region.x + region.width / 2
  }
  if (region.align === "right") {
    return region.x + region.width
  }
  return region.x
}

/**
 * Loads an image from a data URL or blob URL.
 * Rejects cleanly on network or format failures.
 */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || typeof Image === "undefined") {
      reject(new AdCompositionError("loadImage can only be executed in a browser environment"))
      return
    }

    const cleanSrc = typeof src === "string" ? src.trim() : ""
    if (!cleanSrc) {
      reject(new AdCompositionError("Failed to load image asset: image source is empty"))
      return
    }

    const img = new Image()
    img.crossOrigin = "anonymous"

    const cleanup = () => {
      img.onload = null
      img.onerror = null
    }

    img.onload = () => {
      cleanup()
      const loadedWidth = img.naturalWidth || img.width || 0
      const loadedHeight = img.naturalHeight || img.height || 0
      if (loadedWidth <= 0 || loadedHeight <= 0) {
        reject(new AdCompositionError("Failed to load image asset: decoded image has invalid dimensions"))
        return
      }
      resolve(img)
    }

    img.onerror = () => {
      cleanup()
      reject(new AdCompositionError("Failed to load image asset: invalid or unreachable image source"))
    }

    img.src = cleanSrc
  })
}

/**
 * Breaks a single unbroken token into pieces that fit within maxWidth using binary search
 * over Unicode code points so surrogate pairs are preserved without O(N^2) measurement cost.
 */
function breakTokenIntoLines(
  ctx: CanvasRenderingContext2D,
  token: string,
  maxWidth: number
): string[] {
  const chars = Array.from(token)
  if (chars.length === 0) return []

  const chunks: string[] = []
  let start = 0
  while (start < chars.length) {
    let low = start + 1
    let high = chars.length
    let best = start + 1

    while (low <= high) {
      const mid = (low + high) >> 1
      const candidate = chars.slice(start, mid).join("")
      if (ctx.measureText(candidate).width <= maxWidth) {
        best = mid
        low = mid + 1
      } else {
        high = mid - 1
      }
    }

    chunks.push(chars.slice(start, best).join(""))
    start = best
  }

  return chunks
}

/**
 * Word-wrapping algorithm for HTML5 Canvas 2D.
 * Splits text into lines that fit within maxWidth without dropping or truncating words,
 * falling back to code-point breaking for unbroken tokens and non-whitespace scripts.
 */
export function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  if (!text || maxWidth <= 0) {
    return []
  }

  const trimmed = text.trim()
  if (!trimmed) {
    return []
  }

  const paragraphs = trimmed.split(/\r?\n/)
  const lines: string[] = []

  for (const paragraph of paragraphs) {
    const cleanParagraph = paragraph.trim()
    if (!cleanParagraph) continue

    const words = cleanParagraph.split(/\s+/)
    let currentLine = ""

    for (let i = 0; i < words.length; i++) {
      const word = words[i]
      if (!word) continue

      if (currentLine) {
        const testLine = `${currentLine} ${word}`
        if (ctx.measureText(testLine).width <= maxWidth) {
          currentLine = testLine
          continue
        }
        lines.push(currentLine)
        currentLine = ""
      }

      if (ctx.measureText(word).width <= maxWidth) {
        currentLine = word
      } else {
        const chunks = breakTokenIntoLines(ctx, word, maxWidth)
        for (let c = 0; c < chunks.length - 1; c++) {
          lines.push(chunks[c])
        }
        currentLine = chunks[chunks.length - 1] ?? ""
      }
    }

    if (currentLine) {
      lines.push(currentLine)
    }
  }

  return lines
}

/**
 * Backward-compatible wrapText helper.
 */
export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines?: number
): string[] {
  if (!text || maxWidth <= 0) return []
  const lines = wrapTextLines(ctx, text, maxWidth)
  if (maxLines && lines.length > maxLines) {
    return lines.slice(0, maxLines)
  }
  return lines
}

export interface FitTextResult {
  lines: string[]
  fontSize: number
  lineHeightPx: number
  totalHeight: number
}

/**
 * Fits multiline advertising text within bounding constraints using adaptive font-size reduction.
 * Throws a descriptive AdCompositionError if the exact text cannot fit without truncation.
 */
export function fitTextToBox(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxHeight: number,
  maxLines: number,
  preferredFontSize: number,
  minFontSize: number,
  fontTemplate: (size: number) => string,
  elementName: string,
  lineHeightMultiplier = 1.25
): FitTextResult {
  if (!text || maxWidth <= 0 || maxHeight <= 0) {
    return { lines: [], fontSize: preferredFontSize, lineHeightPx: 0, totalHeight: 0 }
  }

  for (let size = preferredFontSize; size >= minFontSize; size -= 1) {
    ctx.font = fontTemplate(size)
    const lines = wrapTextLines(ctx, text, maxWidth)
    const lineHeightPx = Math.round(size * lineHeightMultiplier)
    const totalHeight = lines.length * lineHeightPx

    // Ensure every line fits within maxWidth and line count fits within maxLines and maxHeight
    const allLinesFit = lines.every(line => ctx.measureText(line).width <= maxWidth + 1)

    if (lines.length <= maxLines && totalHeight <= maxHeight && allLinesFit) {
      return {
        lines,
        fontSize: size,
        lineHeightPx,
        totalHeight
      }
    }
  }

  throw new AdCompositionError(
    `Advertising text overflow: '${elementName}' cannot fit within allowed space (${maxWidth}x${maxHeight}px, max ${maxLines} lines) even at minimum font size (${minFontSize}px). Content must be shortened to maintain advertising integrity.`,
    "TEXT_OVERFLOW"
  )
}

interface FitPillResult {
  lines: string[]
  fontSize: number
  lineHeightPx: number
}

function fitPillText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxHeight: number,
  preferredFontSize: number,
  minSingleLineFontSize: number,
  minWrappedFontSize: number,
  fontTemplate: (size: number) => string,
  elementName: string
): FitPillResult {
  if (maxWidth <= 0 || maxHeight <= 0) {
    throw new AdCompositionError(
      `Advertising text overflow: '${elementName}' ("${text}") cannot fit within allowed bounds (${maxWidth}x${maxHeight}px).`,
      "BUTTON_TEXT_OVERFLOW"
    )
  }

  for (let size = preferredFontSize; size >= minSingleLineFontSize; size -= 1) {
    ctx.font = fontTemplate(size)
    if (ctx.measureText(text).width <= maxWidth) {
      return {
        lines: [text],
        fontSize: size,
        lineHeightPx: Math.round(size * 1.2)
      }
    }
  }

  const lineHeightMultiplier = 1.18
  for (let size = preferredFontSize; size >= minWrappedFontSize; size -= 1) {
    ctx.font = fontTemplate(size)
    const lines = wrapTextLines(ctx, text, maxWidth)
    const lineHeightPx = Math.round(size * lineHeightMultiplier)
    const totalHeight = lines.length * lineHeightPx
    const allLinesFit =
      lines.length > 0 &&
      lines.every(line => ctx.measureText(line).width <= maxWidth + 1)

    if (allLinesFit && totalHeight <= maxHeight) {
      return {
        lines,
        fontSize: size,
        lineHeightPx
      }
    }
  }

  throw new AdCompositionError(
    `Advertising text overflow: '${elementName}' ("${text}") cannot fit within allowed bounds (${maxWidth}x${maxHeight}px) even at minimum font size (${minWrappedFontSize}px).`,
    "BUTTON_TEXT_OVERFLOW"
  )
}

function drawPillTextLines(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; width: number; height: number },
  fit: FitPillResult
): void {
  const centerX = box.x + box.width / 2
  ctx.textAlign = "center"
  if (fit.lines.length === 1) {
    ctx.textBaseline = "middle"
    ctx.fillText(fit.lines[0], centerX, box.y + box.height / 2)
    return
  }

  const totalHeight = fit.lines.length * fit.lineHeightPx
  const startY = box.y + (box.height - totalHeight) / 2
  ctx.textBaseline = "top"
  fit.lines.forEach((line, idx) => {
    ctx.fillText(line, centerX, startY + idx * fit.lineHeightPx)
  })
}

/**
 * Fits single-line text (e.g. CTA button, price badge) using adaptive font-size reduction.
 * Throws a descriptive AdCompositionError if the exact text cannot fit.
 */
export function fitSingleLineText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  preferredFontSize: number,
  minFontSize: number,
  fontTemplate: (size: number) => string,
  elementName: string
): number {
  for (let size = preferredFontSize; size >= minFontSize; size -= 1) {
    ctx.font = fontTemplate(size)
    if (ctx.measureText(text).width <= maxWidth) {
      return size
    }
  }

  throw new AdCompositionError(
    `Advertising text overflow: '${elementName}' ("${text}") cannot fit within allowed width (${maxWidth}px) even at minimum font size (${minFontSize}px).`,
    "BUTTON_TEXT_OVERFLOW"
  )
}

/**
 * Renders a rounded rectangle path with cross-browser fallback.
 */
export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2)
  if (typeof ctx.roundRect === "function") {
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, r)
  } else {
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.lineTo(x + width - r, y)
    ctx.quadraticCurveTo(x + width, y, x + width, y + r)
    ctx.lineTo(x + width, y + height - r)
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
    ctx.lineTo(x + r, y + height)
    ctx.quadraticCurveTo(x, y + height, x, y + height - r)
    ctx.lineTo(x, y + r)
    ctx.quadraticCurveTo(x, y, x + r, y)
    ctx.closePath()
  }
}

/**
 * Renders an advertisement composition directly onto an HTML5 Canvas.
 * Returns the populated canvas and the computed layout.
 */
export async function renderAdCompositionToCanvas(
  input: AdCompositionInput,
  targetCanvas?: HTMLCanvasElement
): Promise<{ canvas: HTMLCanvasElement; layout: AdComputedLayout }> {
  // 1. Validate Input
  const parsed = AdCompositionInputSchema.safeParse(input)
  if (!parsed.success) {
    const errorDetails = parsed.error.issues.map(i => `${i.path.join(".")}: ${i.message}`).join("; ")
    throw new AdCompositionError(`Invalid composition input parameters: ${errorDetails}`)
  }
  const validated = parsed.data

  // 2. Validate Browser Environment
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new AdCompositionError("AdCanvasRenderer requires a browser DOM environment with HTMLCanvasElement support.")
  }

  const formatFallback = AD_FORMATS[validated.format]
  const useSolidBg = Boolean(
    validated.styling?.useSolidBackground && validated.styling?.backgroundColor
  )
  const includeProduct = Boolean(
    validated.productImage && validated.styling?.showProduct !== false
  )
  const includeLogo = Boolean(
    validated.logoImage && validated.styling?.showLogo !== false
  )

  // 3. Load Image Assets in Parallel
  const [bgImg, productImg, logoImg] = await Promise.all([
    useSolidBg ? Promise.resolve(undefined) : loadImage(validated.backgroundImage),
    includeProduct && validated.productImage
      ? loadImage(validated.productImage)
      : Promise.resolve(undefined),
    includeLogo && validated.logoImage
      ? loadImage(validated.logoImage)
      : Promise.resolve(undefined)
  ])

  // 4. Calculate Deterministic Layout Geometry
  const layout = calculateAdLayout(validated, {
    background: {
      width: bgImg ? bgImg.naturalWidth || bgImg.width || formatFallback.width : formatFallback.width,
      height: bgImg ? bgImg.naturalHeight || bgImg.height || formatFallback.height : formatFallback.height
    },
    ...(productImg
      ? {
          product: {
            width: productImg.naturalWidth || productImg.width || 800,
            height: productImg.naturalHeight || productImg.height || 800
          }
        }
      : {}),
    logo: logoImg
      ? {
          width: logoImg.naturalWidth || logoImg.width || 200,
          height: logoImg.naturalHeight || logoImg.height || 60
        }
      : undefined
  })

  // 5. Initialize Canvas
  const canvas = targetCanvas || document.createElement("canvas")
  canvas.width = layout.dimensions.width
  canvas.height = layout.dimensions.height

  const ctx = canvas.getContext("2d")
  if (!ctx) {
    throw new AdCompositionError("Failed to acquire 2D rendering context from canvas.")
  }

  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = "high"

  // 6. Layer 1: Background Fill & Image
  const bg = layout.elements.background
  if (bg.fillColor) {
    ctx.save()
    ctx.fillStyle = bg.fillColor
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.restore()
  }
  if (bgImg && !bg.useSolidBackground) {
    ctx.drawImage(bgImg, bg.destX, bg.destY, bg.destWidth, bg.destHeight)
  }

  // 7 & 8. Render Scrim and Product layers strictly respecting computed layerOrder
  const renderScrimLayer = () => {
    if (!layout.elements.scrim) return
    const scrim = layout.elements.scrim
    const { r, g, b } = parseRgbChannels(scrim.color)
    const peakOverride = scrim.opacity

    if (peakOverride === undefined || peakOverride > 0) {
      ctx.save()
      let gradient: CanvasGradient

      if (scrim.direction === "bottom-to-top") {
        const startAlpha = peakOverride !== undefined ? peakOverride : 0.78
        const midAlpha = peakOverride !== undefined ? Number((peakOverride * 0.58).toFixed(3)) : 0.45
        const hl = layout.elements.headline
        const pt = layout.elements.primaryText
        const hlBottom = hl.y + hl.height
        const hasDualEdgeCoverage =
          scrim.y <= hl.y &&
          scrim.y + scrim.height >= pt.y &&
          hlBottom < pt.y

        gradient = ctx.createLinearGradient(0, scrim.y + scrim.height, 0, scrim.y)
        gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${startAlpha})`)

        if (hasDualEdgeCoverage) {
          const scrimSpan = Math.max(1, scrim.height)
          const scrimBottom = scrim.y + scrim.height
          const toOffset = (yPos: number) =>
            Math.max(0, Math.min(1, Number(((scrimBottom - yPos) / scrimSpan).toFixed(4))))

          const bottomSolidY = pt.y + Math.round(pt.height * 0.35)
          const bottomFadeEndY = Math.max(
            hlBottom + 24,
            pt.y - Math.round(canvas.height * 0.06)
          )
          const topFadeStartY = Math.min(
            pt.y - 24,
            hlBottom + Math.round(canvas.height * 0.05)
          )

          const rawBottomMid = Math.max(0.05, Math.min(0.4, toOffset(bottomSolidY)))
          const rawTopHold = Math.min(
            0.96,
            Math.max(rawBottomMid + 0.12, toOffset(hlBottom))
          )
          const bottomZero = Math.max(
            rawBottomMid + 0.02,
            Math.min(rawTopHold - 0.04, toOffset(bottomFadeEndY))
          )
          const topZero = Math.min(
            rawTopHold - 0.02,
            Math.max(bottomZero, toOffset(topFadeStartY))
          )

          const bottomMidAlpha =
            peakOverride !== undefined ? Number((peakOverride * 0.65).toFixed(3)) : 0.52
          const topHoldAlpha =
            peakOverride !== undefined ? Number((peakOverride * 0.72).toFixed(3)) : 0.56
          const topEdgeAlpha =
            peakOverride !== undefined ? Number((peakOverride * 0.85).toFixed(3)) : 0.66

          gradient.addColorStop(rawBottomMid, `rgba(${r}, ${g}, ${b}, ${bottomMidAlpha})`)
          gradient.addColorStop(bottomZero, `rgba(${r}, ${g}, ${b}, 0)`)
          if (topZero > bottomZero) {
            gradient.addColorStop(topZero, `rgba(${r}, ${g}, ${b}, 0)`)
          }
          gradient.addColorStop(rawTopHold, `rgba(${r}, ${g}, ${b}, ${topHoldAlpha})`)
          gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${topEdgeAlpha})`)
        } else {
          gradient.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${midAlpha})`)
          gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
        }
      } else if (scrim.direction === "left-to-right") {
        const startAlpha = peakOverride !== undefined ? peakOverride : 0.85
        const midAlpha = peakOverride !== undefined ? Number((peakOverride * 0.65).toFixed(3)) : 0.55
        gradient = ctx.createLinearGradient(scrim.x, 0, scrim.x + scrim.width, 0)
        gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${startAlpha})`)
        gradient.addColorStop(0.6, `rgba(${r}, ${g}, ${b}, ${midAlpha})`)
        gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
      } else if (scrim.direction === "right-to-left") {
        const startAlpha = peakOverride !== undefined ? peakOverride : 0.85
        const midAlpha = peakOverride !== undefined ? Number((peakOverride * 0.65).toFixed(3)) : 0.55
        gradient = ctx.createLinearGradient(scrim.x + scrim.width, 0, scrim.x, 0)
        gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${startAlpha})`)
        gradient.addColorStop(0.6, `rgba(${r}, ${g}, ${b}, ${midAlpha})`)
        gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
      } else {
        const startAlpha = peakOverride !== undefined ? peakOverride : 0.65
        const midAlpha = peakOverride !== undefined ? Number((peakOverride * 0.62).toFixed(3)) : 0.4
        gradient = ctx.createLinearGradient(0, scrim.y, 0, scrim.y + scrim.height)
        gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${startAlpha})`)
        gradient.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${midAlpha})`)
        gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
      }

      ctx.fillStyle = gradient
      ctx.fillRect(scrim.x, scrim.y, scrim.width, scrim.height)
      ctx.restore()
    }
  }

  const renderProductLayer = () => {
    const prod = layout.elements.product
    if (!productImg || prod.visible === false) return

    const prodOpacity = prod.opacity ?? 1
    const treatment = prod.treatment ?? "none"
    const shadow = prod.shadow ?? {
      enabled: true,
      intensity: 0.35,
      blur: 28,
      offsetX: 0,
      offsetY: 14
    }

    // Optional visual separation treatments drawn cleanly behind the product cutout
    if (treatment === "spotlight") {
      const centerX = prod.x + prod.width / 2
      const centerY = prod.y + prod.height / 2
      const radius = Math.max(prod.width, prod.height) * 0.72
      ctx.save()
      ctx.globalAlpha = prodOpacity
      if (typeof ctx.createRadialGradient === "function") {
        const glow = ctx.createRadialGradient(
          centerX,
          centerY,
          radius * 0.1,
          centerX,
          centerY,
          radius
        )
        glow.addColorStop(0, "rgba(255, 255, 255, 0.34)")
        glow.addColorStop(0.55, "rgba(255, 255, 255, 0.12)")
        glow.addColorStop(1, "rgba(255, 255, 255, 0)")
        ctx.fillStyle = glow
        ctx.fillRect(
          Math.max(0, centerX - radius),
          Math.max(0, centerY - radius),
          Math.min(canvas.width, radius * 2),
          Math.min(canvas.height, radius * 2)
        )
      } else {
        drawRoundedRect(
          ctx,
          prod.x,
          prod.y,
          prod.width,
          prod.height,
          Math.round(Math.min(prod.width, prod.height) * 0.2)
        )
        ctx.fillStyle = "rgba(255, 255, 255, 0.14)"
        ctx.fill()
      }
      ctx.restore()
    } else if (treatment === "pedestal-shadow") {
      const contactW = Math.round(prod.width * 0.78)
      const contactH = Math.max(14, Math.round(prod.height * 0.08))
      const contactX = prod.x + Math.round((prod.width - contactW) / 2)
      const contactY = Math.min(
        canvas.height - contactH,
        prod.y + prod.height - Math.round(contactH * 0.35)
      )
      const cx = contactX + contactW / 2
      const cy = contactY + contactH / 2
      ctx.save()
      ctx.globalAlpha = prodOpacity * 0.85
      if (
        typeof ctx.createRadialGradient === "function" &&
        typeof ctx.translate === "function" &&
        typeof ctx.scale === "function"
      ) {
        ctx.translate(cx, cy)
        ctx.scale(1, contactH / Math.max(1, contactW))
        const r = contactW / 2
        const contactGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
        contactGrad.addColorStop(0, "rgba(0, 0, 0, 0.5)")
        contactGrad.addColorStop(0.55, "rgba(0, 0, 0, 0.22)")
        contactGrad.addColorStop(1, "rgba(0, 0, 0, 0)")
        ctx.fillStyle = contactGrad
        ctx.fillRect(-r, -r, contactW, contactW)
      } else {
        drawRoundedRect(ctx, contactX, contactY, contactW, contactH, contactH / 2)
        ctx.fillStyle = "rgba(0, 0, 0, 0.35)"
        ctx.fill()
      }
      ctx.restore()
    } else if (treatment === "framed-card") {
      const cardRadius = Math.max(12, Math.round(Math.min(prod.width, prod.height) * 0.05))
      ctx.save()
      ctx.globalAlpha = prodOpacity
      if (shadow.enabled && shadow.intensity > 0) {
        ctx.shadowColor = `rgba(0, 0, 0, ${Math.min(1, shadow.intensity * 0.75)})`
        ctx.shadowBlur = shadow.blur
        ctx.shadowOffsetX = shadow.offsetX
        ctx.shadowOffsetY = shadow.offsetY
      }
      drawRoundedRect(ctx, prod.x, prod.y, prod.width, prod.height, cardRadius)
      ctx.fillStyle = "rgba(255, 255, 255, 0.92)"
      ctx.fill()
      ctx.shadowColor = "transparent"
      ctx.shadowBlur = 0
      if (typeof ctx.stroke === "function") {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.45)"
        ctx.lineWidth = 2
        ctx.stroke()
      }
      ctx.restore()
    }

    // Draw the product image itself (insetting cleanly inside framed-card if active)
    const inset =
      treatment === "framed-card"
        ? Math.min(20, Math.max(8, Math.round(Math.min(prod.width, prod.height) * 0.045)))
        : 0
    const drawX = prod.x + inset
    const drawY = prod.y + inset
    const drawW = Math.max(16, prod.width - inset * 2)
    const drawH = Math.max(16, prod.height - inset * 2)

    ctx.save()
    ctx.globalAlpha = prodOpacity
    if (treatment !== "framed-card" && shadow.enabled && shadow.intensity > 0) {
      ctx.shadowColor = `rgba(0, 0, 0, ${Math.max(0, Math.min(1, shadow.intensity))})`
      ctx.shadowBlur = Math.max(0, shadow.blur)
      ctx.shadowOffsetX = shadow.offsetX
      ctx.shadowOffsetY = shadow.offsetY
    }
    ctx.drawImage(productImg, drawX, drawY, drawW, drawH)
    ctx.restore()
  }

  const productIndex = layout.layerOrder.indexOf("product")
  const scrimIndex = layout.layerOrder.indexOf("scrim")
  if (productIndex !== -1 && (scrimIndex === -1 || productIndex < scrimIndex)) {
    renderProductLayer()
    renderScrimLayer()
  } else {
    renderScrimLayer()
    renderProductLayer()
  }

  // 9. Layer 4: Brand Logo (if provided)
  if (logoImg && layout.elements.logo) {
    const logo = layout.elements.logo
    ctx.save()
    ctx.drawImage(logoImg, logo.x, logo.y, logo.width, logo.height)
    ctx.restore()
  }

  // 10. Layer 5: Headline (Exact text, adaptive font sizing, descriptive overflow protection)
  const hl = layout.elements.headline
  ctx.save()
  ctx.fillStyle = hl.color
  ctx.textAlign = hl.align
  ctx.textBaseline = "top"
  ctx.shadowColor = "rgba(0, 0, 0, 0.45)"
  ctx.shadowBlur = 8
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 2

  const hlFontTemplate = (size: number) =>
    `bold ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`
  const minHeadlineFontSize = Math.min(26, Math.round(hl.fontSize * 0.6))

  const hlFit = fitTextToBox(
    ctx,
    validated.headline,
    hl.width,
    hl.height,
    hl.maxLines,
    hl.fontSize,
    minHeadlineFontSize,
    hlFontTemplate,
    "Headline",
    hl.lineHeight
  )

  ctx.font = hlFontTemplate(hlFit.fontSize)
  const hlLineX = getAlignedTextX(hl)
  hlFit.lines.forEach((line, idx) => {
    ctx.fillText(line, hlLineX, hl.y + idx * hlFit.lineHeightPx)
  })
  ctx.restore()

  // 11. Layer 6: Primary Text (Exact text, adaptive font sizing, descriptive overflow protection)
  const pt = layout.elements.primaryText
  ctx.save()
  ctx.fillStyle = pt.color
  ctx.textAlign = pt.align
  ctx.textBaseline = "top"
  ctx.shadowColor = "rgba(0, 0, 0, 0.4)"
  ctx.shadowBlur = 6
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 2

  const ptFontTemplate = (size: number) =>
    `500 ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`
  const minPrimaryFontSize = Math.min(15, Math.round(pt.fontSize * 0.65))

  const ptFit = fitTextToBox(
    ctx,
    validated.primaryText,
    pt.width,
    pt.height,
    pt.maxLines,
    pt.fontSize,
    minPrimaryFontSize,
    ptFontTemplate,
    "Primary Text",
    pt.lineHeight
  )

  ctx.font = ptFontTemplate(ptFit.fontSize)
  const ptLineX = getAlignedTextX(pt)
  ptFit.lines.forEach((line, idx) => {
    ctx.fillText(line, ptLineX, pt.y + idx * ptFit.lineHeightPx)
  })
  ctx.restore()

  // 12. Layer 6b: Description (if provided)
  if (layout.elements.description && validated.description) {
    const desc = layout.elements.description
    ctx.save()
    ctx.fillStyle = desc.color
    ctx.textAlign = desc.align
    ctx.textBaseline = "top"
    ctx.shadowColor = "rgba(0, 0, 0, 0.35)"
    ctx.shadowBlur = 4
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 1

    const descFontTemplate = (size: number) =>
      `normal ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`
    const minDescFontSize = Math.min(13, Math.round(desc.fontSize * 0.7))

    const descFit = fitTextToBox(
      ctx,
      validated.description,
      desc.width,
      desc.height,
      desc.maxLines,
      desc.fontSize,
      minDescFontSize,
      descFontTemplate,
      "Description",
      desc.lineHeight
    )

    ctx.font = descFontTemplate(descFit.fontSize)
    const descLineX = getAlignedTextX(desc)
    descFit.lines.forEach((line, idx) => {
      ctx.fillText(line, descLineX, desc.y + idx * descFit.lineHeightPx)
    })
    ctx.restore()
  }

  // 13. Layer 7: Badge (Price & Offer)
  if (layout.elements.badge) {
    const badge = layout.elements.badge
    ctx.save()

    const badgeFontTemplate = (size: number) =>
      `bold ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`
    const maxBadgeTextWidth = badge.width - 20
    const maxBadgeTextHeight = badge.height - 10

    const badgeFit = fitPillText(
      ctx,
      badge.text,
      maxBadgeTextWidth,
      maxBadgeTextHeight,
      badge.fontSize,
      12,
      10,
      badgeFontTemplate,
      "Price/Offer Badge"
    )

    drawRoundedRect(ctx, badge.x, badge.y, badge.width, badge.height, badge.borderRadius)
    ctx.fillStyle = badge.backgroundColor
    ctx.fill()

    ctx.font = badgeFontTemplate(badgeFit.fontSize)
    ctx.fillStyle = badge.textColor
    drawPillTextLines(ctx, badge, badgeFit)
    ctx.restore()
  }

  // 14. Layer 8: Call To Action Button
  const cta = layout.elements.ctaButton
  ctx.save()
  ctx.shadowColor = "rgba(0, 0, 0, 0.3)"
  ctx.shadowBlur = 16
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 6
  drawRoundedRect(ctx, cta.x, cta.y, cta.width, cta.height, cta.borderRadius)
  ctx.fillStyle = cta.backgroundColor
  ctx.fill()
  ctx.restore()

  ctx.save()
  const ctaFontTemplate = (size: number) =>
    `bold ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`
  const maxCtaTextWidth = cta.width - 24
  const maxCtaTextHeight = cta.height - 12

  const ctaFit = fitPillText(
    ctx,
    cta.text,
    maxCtaTextWidth,
    maxCtaTextHeight,
    cta.fontSize,
    13,
    11,
    ctaFontTemplate,
    "Call to Action"
  )

  ctx.font = ctaFontTemplate(ctaFit.fontSize)
  ctx.fillStyle = cta.textColor
  drawPillTextLines(ctx, cta, ctaFit)
  ctx.restore()

  return { canvas, layout }
}

/**
 * End-to-end composition function: renders advertising creative and exports as a high-quality Blob.
 */
export async function renderAdComposition(
  input: AdCompositionInput,
  customCanvas?: HTMLCanvasElement
): Promise<AdCompositionOutput> {
  const { canvas, layout } = await renderAdCompositionToCanvas(input, customCanvas)

  const mimeType =
    input.outputFormat === "webp"
      ? "image/webp"
      : input.outputFormat === "jpeg"
      ? "image/jpeg"
      : "image/png"

  const rawQuality = input.quality
  const quality =
    typeof rawQuality === "number" && Number.isFinite(rawQuality)
      ? Math.min(1, Math.max(0.1, rawQuality))
      : 0.92

  try {
    if (canvas.width <= 0 || canvas.height <= 0) {
      throw new AdCompositionError("Canvas dimensions must be positive before export.")
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      if (typeof canvas.toBlob === "function") {
        try {
          canvas.toBlob(
            b => {
              if (b && b.size > 0) {
                resolve(b)
              } else {
                reject(
                  new AdCompositionError(
                    "Failed to generate valid image blob from canvas"
                  )
                )
              }
            },
            mimeType,
            quality
          )
        } catch (err) {
          reject(
            new AdCompositionError(
              `Canvas toBlob export failed: ${err instanceof Error ? err.message : String(err)}`
            )
          )
        }
      } else if (typeof canvas.toDataURL === "function") {
        try {
          const dataUrl = canvas.toDataURL(mimeType, quality)
          if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) {
            reject(
              new AdCompositionError("Canvas fallback failed to produce a data URL.")
            )
            return
          }
          const parts = dataUrl.split(",")
          const header = parts[0] || ""
          const payload = parts[1] || ""
          if (!payload || !header.includes(";base64")) {
            reject(
              new AdCompositionError(
                "Canvas export fallback produced an invalid or empty image payload."
              )
            )
            return
          }
          const mimeMatch = header.match(/^data:([^;]+);base64/i)
          const mime = mimeMatch?.[1] || mimeType
          const byteString = atob(payload)
          const ab = new ArrayBuffer(byteString.length)
          const ia = new Uint8Array(ab)
          for (let i = 0; i < byteString.length; i++) {
            ia[i] = byteString.charCodeAt(i)
          }
          const fallbackBlob = new Blob([ab], { type: mime })
          if (fallbackBlob.size <= 0) {
            reject(
              new AdCompositionError("Canvas fallback generated an empty image blob.")
            )
            return
          }
          resolve(fallbackBlob)
        } catch (err) {
          reject(new AdCompositionError(`Canvas export fallback failed: ${String(err)}`))
        }
      } else {
        reject(new AdCompositionError("Canvas does not support toBlob or toDataURL"))
      }
    })

    return {
      blob,
      dimensions: layout.dimensions,
      format: layout.format,
      mimeType,
      renderedAt: new Date().toISOString()
    }
  } finally {
    // Release offscreen bitmap buffer cleanly when caller did not supply a live preview canvas
    if (!customCanvas) {
      canvas.width = 0
      canvas.height = 0
    }
  }
}
