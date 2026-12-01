import {
  AD_FORMATS,
  AdCompositionInput,
  AdCompositionStyling,
  AdComputedLayout,
  AdFormatName,
  AdLayoutBoundingBoxes,
  AdLayoutError,
  AdSafeMargins,
  ProductHorizontalAlign,
  Rect,
  TextRegionLayout
} from "@/types/adcraft"

export const PRODUCT_BASE_FIT_RATIO = 0.8
export const DEFAULT_PRODUCT_SHADOW = {
  enabled: true,
  intensity: 0.35,
  blur: 28,
  offsetX: 0,
  offsetY: 14
} as const

export interface ProductPlacementOptions {
  align?: ProductHorizontalAlign
  offsetX?: number
  offsetY?: number
}

export interface AssetDimensions {
  background?: { width: number; height: number }
  product?: { width: number; height: number }
  logo?: { width: number; height: number }
}

/**
 * Returns conservative safe margins for each advertising format.
 * In Story format (9:16), conservative safe zones reserve:
 * - 250px at top (avoids user profile, story bars)
 * - 320px at bottom (avoids reply bar, like buttons, attribution)
 */
export function getFormatSafeMargins(format: AdFormatName): AdSafeMargins {
  switch (format) {
    case "story":
      return {
        top: 250,
        right: 70,
        bottom: 320,
        left: 70
      }
    case "landscape":
      return {
        top: 50,
        right: 60,
        bottom: 50,
        left: 60
      }
    case "portrait":
      return {
        top: 60,
        right: 60,
        bottom: 60,
        left: 60
      }
    case "square":
    default:
      return {
        top: 60,
        right: 60,
        bottom: 60,
        left: 60
      }
  }
}

/**
 * Calculates mathematical cover cropping for background image.
 * Ensures the background covers the canvas entirely without stretching.
 */
export function calculateBackgroundCover(
  canvasWidth: number,
  canvasHeight: number,
  bgWidth = canvasWidth,
  bgHeight = canvasHeight
) {
  if (bgWidth <= 0 || bgHeight <= 0) {
    throw new AdLayoutError("Invalid background image dimensions (must be > 0)")
  }

  const scale = Math.max(canvasWidth / bgWidth, canvasHeight / bgHeight)
  const destWidth = Math.round(bgWidth * scale)
  const destHeight = Math.round(bgHeight * scale)
  const destX = Math.round((canvasWidth - destWidth) / 2)
  const destY = Math.round((canvasHeight - destHeight) / 2)

  return {
    sourceWidth: bgWidth,
    sourceHeight: bgHeight,
    destX,
    destY,
    destWidth,
    destHeight
  }
}

/**
 * Fits a rectangle inside a bounding box while strictly preserving aspect ratio.
 */
export function fitWithinBox(
  targetWidth: number,
  targetHeight: number,
  boxWidth: number,
  boxHeight: number
): { width: number; height: number } {
  if (targetWidth <= 0 || targetHeight <= 0 || boxWidth <= 0 || boxHeight <= 0) {
    throw new AdLayoutError("Dimensions must be positive numbers")
  }

  const scale = Math.min(boxWidth / targetWidth, boxHeight / targetHeight)
  return {
    width: Math.round(targetWidth * scale),
    height: Math.round(targetHeight * scale)
  }
}

/**
 * Calculates deterministic product placement within available bounds.
 * Supports "center", "right", "bottom", and "floating", plus optional
 * horizontal alignment and fine-grained percentage offsets clamped inside availableBox.
 */
export function calculateProductPlacement(
  placement: "center" | "right" | "bottom" | "floating" | undefined,
  fittedProduct: { width: number; height: number },
  availableBox: { x: number; y: number; width: number; height: number },
  format: AdFormatName,
  options?: ProductPlacementOptions
): { x: number; y: number } {
  const horizontalSlack = Math.max(0, availableBox.width - fittedProduct.width)
  const verticalSlack = Math.max(0, availableBox.height - fittedProduct.height)

  const resolvedAlign: ProductHorizontalAlign =
    options?.align ??
    (placement === "right" && format !== "landscape" ? "right" : "center")

  // Base horizontal placement
  let baseX: number
  if (resolvedAlign === "left") {
    baseX = availableBox.x
  } else if (resolvedAlign === "right") {
    baseX = availableBox.x + horizontalSlack
  } else {
    baseX = availableBox.x + Math.round(horizontalSlack / 2)
  }

  // Base vertical placement
  let baseY: number
  switch (placement) {
    case "bottom":
      baseY = availableBox.y + verticalSlack
      break
    case "floating":
      // Lifted towards upper 25% of available vertical slack for an elevated floating feel
      baseY = availableBox.y + Math.round(verticalSlack * 0.25)
      break
    case "right":
    case "center":
    default:
      baseY = availableBox.y + Math.round(verticalSlack / 2)
      break
  }

  const minX = availableBox.x
  const maxX = availableBox.x + horizontalSlack
  const minY = availableBox.y
  const maxY = availableBox.y + verticalSlack

  const offsetX = Math.max(-100, Math.min(100, options?.offsetX ?? 0))
  const offsetY = Math.max(-100, Math.min(100, options?.offsetY ?? 0))

  let x = baseX
  if (offsetX < 0) {
    x = baseX + (offsetX / 100) * (baseX - minX)
  } else if (offsetX > 0) {
    x = baseX + (offsetX / 100) * (maxX - baseX)
  }

  let y = baseY
  if (offsetY < 0) {
    y = baseY + (offsetY / 100) * (baseY - minY)
  } else if (offsetY > 0) {
    y = baseY + (offsetY / 100) * (maxY - baseY)
  }

  return {
    x: Math.max(minX, Math.min(maxX, Math.round(x))),
    y: Math.max(minY, Math.min(maxY, Math.round(y)))
  }
}

function getSpacingMultiplier(spacing?: "compact" | "normal" | "relaxed"): number {
  if (spacing === "compact") return 0.75
  if (spacing === "relaxed") return 1.25
  return 1
}

function scaleGap(baseGap: number, multiplier: number): number {
  return multiplier === 1 ? baseGap : Math.round(baseGap * multiplier)
}

function resolveFontSize(baseSize: number, fontScale?: number): number {
  if (!fontScale || fontScale === 1) return baseSize
  return Math.max(12, Math.round(baseSize * fontScale))
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim()
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map(ch => ch + ch)
          .join("")
      : clean
  if (full.length !== 6) return hex
  const r = parseInt(full.slice(0, 2), 16)
  const g = parseInt(full.slice(2, 4), 16)
  const b = parseInt(full.slice(4, 6), 16)
  if ([r, g, b].some(Number.isNaN)) return hex
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function buildProductElementLayout(
  styling: AdCompositionStyling | undefined,
  rawProductW: number,
  rawProductH: number,
  availableBox: { x: number; y: number; width: number; height: number },
  format: AdFormatName,
  visible: boolean
): AdLayoutBoundingBoxes["product"] {
  const productAspect = rawProductW / rawProductH
  const baseFitted = fitWithinBox(
    rawProductW,
    rawProductH,
    availableBox.width,
    availableBox.height
  )
  const scaleMultiplier = Math.min(
    1,
    Math.max(0.35, PRODUCT_BASE_FIT_RATIO * (styling?.productScale ?? 1))
  )
  const minBoundW = Math.min(48, availableBox.width)
  const minBoundH = Math.min(48, availableBox.height)
  const fittedProduct = fitWithinBox(
    rawProductW,
    rawProductH,
    Math.min(availableBox.width, Math.max(minBoundW, Math.round(baseFitted.width * scaleMultiplier))),
    Math.min(availableBox.height, Math.max(minBoundH, Math.round(baseFitted.height * scaleMultiplier)))
  )

  const productPos = calculateProductPlacement(
    styling?.productPlacement,
    fittedProduct,
    availableBox,
    format,
    {
      align: styling?.productAlign,
      offsetX: styling?.productOffsetX,
      offsetY: styling?.productOffsetY
    }
  )

  return {
    x: productPos.x,
    y: productPos.y,
    width: fittedProduct.width,
    height: fittedProduct.height,
    aspectRatio: productAspect,
    ...(visible ? {} : { visible: false }),
    opacity: styling?.productOpacity ?? 1,
    layer: styling?.productLayer ?? "above-scrim",
    treatment: styling?.productTreatment ?? "none",
    bounds: { ...availableBox },
    shadow: {
      enabled: styling?.productShadowEnabled ?? DEFAULT_PRODUCT_SHADOW.enabled,
      intensity:
        styling?.productShadowIntensity ?? DEFAULT_PRODUCT_SHADOW.intensity,
      blur: styling?.productShadowBlur ?? DEFAULT_PRODUCT_SHADOW.blur,
      offsetX:
        styling?.productShadowOffsetX ?? DEFAULT_PRODUCT_SHADOW.offsetX,
      offsetY: styling?.productShadowOffsetY ?? DEFAULT_PRODUCT_SHADOW.offsetY
    }
  }
}

function alignRectX(
  regionX: number,
  regionWidth: number,
  itemWidth: number,
  align: "left" | "center" | "right"
): number {
  if (align === "center") {
    return regionX + Math.round((regionWidth - itemWidth) / 2)
  }
  if (align === "right") {
    return regionX + regionWidth - itemWidth
  }
  return regionX
}

/**
 * Pure layout calculation engine for AdCraft AI.
 * Computes deterministic bounding boxes, safe margins, and typography layout.
 */
export function calculateAdLayout(
  input: AdCompositionInput,
  assetDimensions?: AssetDimensions
): AdComputedLayout {
  const formatConfig = AD_FORMATS[input.format]
  if (!formatConfig) {
    throw new AdLayoutError(`Unsupported format '${input.format}'`)
  }

  const canvasWidth = formatConfig.width
  const canvasHeight = formatConfig.height
  const safeMargins = getFormatSafeMargins(input.format)

  const contentWidth = canvasWidth - safeMargins.left - safeMargins.right
  const contentHeight = canvasHeight - safeMargins.top - safeMargins.bottom

  if (contentWidth <= 0 || contentHeight <= 0) {
    throw new AdLayoutError("Safe margin constraints exceed canvas dimensions")
  }

  const styling = input.styling
  const spacingMult = getSpacingMultiplier(styling?.spacing)
  const fontScale = styling?.fontScale
  const includeDescription = Boolean(
    input.description?.trim() && styling?.showDescription !== false
  )
  const resolvedBadgeText =
    styling?.showBadge === false
      ? ""
      : input.badgeText !== undefined
        ? input.badgeText.trim()
        : [input.price, input.offer].filter(Boolean).join(" • ")
  const hasProductImage =
    Boolean(input.productImage) && styling?.showProduct !== false

  // 1. Background Cover Calculation
  const bgDimensions = assetDimensions?.background || {
    width: canvasWidth,
    height: canvasHeight
  }
  const baseBgLayout = calculateBackgroundCover(
    canvasWidth,
    canvasHeight,
    bgDimensions.width,
    bgDimensions.height
  )
  const bgLayout: AdLayoutBoundingBoxes["background"] = {
    ...baseBgLayout,
    ...(styling?.backgroundColor ? { fillColor: styling.backgroundColor } : {}),
    ...(styling?.useSolidBackground ? { useSolidBackground: true } : {})
  }

  // 2. Logo Placement (Optional)
  let logoRect: (Rect & { aspectRatio: number }) | undefined
  let logoBottomY = safeMargins.top

  if (input.logoImage && styling?.showLogo !== false) {
    const rawLogoWidth = assetDimensions?.logo?.width || 200
    const rawLogoHeight = assetDimensions?.logo?.height || 60
    const logoAspect = rawLogoWidth / rawLogoHeight

    const maxLogoWidth = Math.min(220, Math.round(contentWidth * 0.3))
    const maxLogoHeight = 70
    const fittedLogo = fitWithinBox(rawLogoWidth, rawLogoHeight, maxLogoWidth, maxLogoHeight)

    logoRect = {
      x: safeMargins.left,
      y: safeMargins.top,
      width: fittedLogo.width,
      height: fittedLogo.height,
      aspectRatio: logoAspect
    }
    logoBottomY = logoRect.y + logoRect.height + scaleGap(24, spacingMult)
  }

  // 3. Typography & Badges Styling Hints
  const textColorHex = styling?.customTextColor
    ? styling.customTextColor
    : styling?.textColor === "dark"
      ? "#1A1A1A"
      : "#FFFFFF"
  const secondaryTextColorHex = styling?.customTextColor
    ? hexToRgba(styling.customTextColor, 0.88)
    : styling?.textColor === "dark"
      ? "#4A4A4A"
      : "rgba(255, 255, 255, 0.88)"
  const accentColorHex = styling?.accentColor || "#FF4500"
  const ctaTextColorHex = styling?.ctaTextColor || "#FFFFFF"
  const customScrimColor =
    styling?.primaryColor && styling.primaryColor.toLowerCase() !== "#000000"
      ? styling.primaryColor
      : undefined
  const customOverlayOpacity = styling?.overlayOpacity

  // Compute Layout by Format
  let elements: AdLayoutBoundingBoxes

  switch (input.format) {
    case "landscape": {
      // Landscape: Split Screen (Copy left by default, or flipped when textPlacement === "right")
      const leftColWidth = Math.round(contentWidth * 0.52)
      const colGap = 30
      const rightColWidth = contentWidth - leftColWidth - colGap
      const isRightCopy = styling?.textPlacement === "right"
      const textColX = isRightCopy
        ? safeMargins.left + rightColWidth + colGap
        : safeMargins.left
      const productColX = isRightCopy
        ? safeMargins.left
        : safeMargins.left + leftColWidth + colGap
      const landscapeAlign: "left" | "center" | "right" =
        styling?.textAlign || (isRightCopy ? "right" : "left")

      if (logoRect) {
        logoRect.x = alignRectX(textColX, leftColWidth, logoRect.width, landscapeAlign)
      }

      // Product in opposite column
      const rawProductW = assetDimensions?.product?.width || 800
      const rawProductH = assetDimensions?.product?.height || 800
      const rightColBox = {
        x: productColX,
        y: safeMargins.top,
        width: rightColWidth,
        height: contentHeight - 20
      }
      const productRect = buildProductElementLayout(
        styling,
        rawProductW,
        rawProductH,
        rightColBox,
        "landscape",
        hasProductImage
      )

      // Copy Column Text Stack
      let currentY = logoRect ? logoBottomY : safeMargins.top + 10

      const headlineLayout: TextRegionLayout = {
        x: textColX,
        y: currentY,
        width: leftColWidth,
        height: 105,
        fontSize: resolveFontSize(44, fontScale),
        lineHeight: 1.2,
        maxLines: 2,
        align: landscapeAlign,
        color: textColorHex
      }
      currentY += headlineLayout.height + scaleGap(12, spacingMult)

      const primaryTextLayout: TextRegionLayout = {
        x: textColX,
        y: currentY,
        width: leftColWidth,
        height: 75,
        fontSize: resolveFontSize(22, fontScale),
        lineHeight: 1.35,
        maxLines: 3,
        align: landscapeAlign,
        color: secondaryTextColorHex
      }
      currentY += primaryTextLayout.height + scaleGap(12, spacingMult)

      // Optional Description
      let descriptionLayout: TextRegionLayout | undefined
      if (includeDescription) {
        descriptionLayout = {
          x: textColX,
          y: currentY,
          width: leftColWidth,
          height: 52,
          fontSize: resolveFontSize(18, fontScale),
          lineHeight: 1.3,
          maxLines: 2,
          align: landscapeAlign,
          color: secondaryTextColorHex
        }
        currentY += descriptionLayout.height + scaleGap(14, spacingMult)
      }

      // Optional Badge
      let badgeRect: AdLayoutBoundingBoxes["badge"]
      if (resolvedBadgeText) {
        const badgeWidth = Math.min(leftColWidth, Math.max(160, resolvedBadgeText.length * 12 + 32))
        badgeRect = {
          x: alignRectX(textColX, leftColWidth, badgeWidth, landscapeAlign),
          y: currentY,
          width: badgeWidth,
          height: 38,
          text: resolvedBadgeText,
          fontSize: resolveFontSize(18, fontScale),
          backgroundColor: accentColorHex,
          textColor: ctaTextColorHex,
          borderRadius: 8
        }
        currentY += badgeRect.height + scaleGap(16, spacingMult)
      }

      // CTA Button
      const ctaWidth = Math.min(260, leftColWidth)
      const ctaButtonRect = {
        x: alignRectX(textColX, leftColWidth, ctaWidth, landscapeAlign),
        y: Math.min(
          canvasHeight - safeMargins.bottom - 50,
          Math.max(currentY, canvasHeight - safeMargins.bottom - 54)
        ),
        width: ctaWidth,
        height: 50,
        text: input.callToAction,
        fontSize: resolveFontSize(20, fontScale),
        backgroundColor: accentColorHex,
        textColor: ctaTextColorHex,
        borderRadius: 25
      }

      const scrimWidth = Math.round(canvasWidth * 0.65)
      elements = {
        canvas: { width: canvasWidth, height: canvasHeight },
        safeMargins,
        background: bgLayout,
        scrim: {
          x: isRightCopy ? canvasWidth - scrimWidth : 0,
          y: 0,
          width: scrimWidth,
          height: canvasHeight,
          direction: isRightCopy ? "right-to-left" : "left-to-right",
          ...(customScrimColor ? { color: customScrimColor } : {}),
          ...(customOverlayOpacity !== undefined ? { opacity: customOverlayOpacity } : {})
        },
        product: productRect,
        logo: logoRect,
        headline: headlineLayout,
        primaryText: primaryTextLayout,
        description: descriptionLayout,
        badge: badgeRect,
        ctaButton: ctaButtonRect
      }
      break
    }

    case "story": {
      // Story: Vertical Stack with strict Top/Bottom Safe Zones
      const storyAlign: "left" | "center" | "right" =
        styling?.textAlign ||
        (styling?.textPlacement === "left"
          ? "left"
          : styling?.textPlacement === "right"
            ? "right"
            : "center")
      const isStoryTopStack = styling?.textPlacement === "top"

      let currentTopY = safeMargins.top
      if (logoRect) {
        logoRect.x = alignRectX(safeMargins.left, contentWidth, logoRect.width, storyAlign)
        logoRect.y = safeMargins.top
        currentTopY = logoRect.y + logoRect.height + scaleGap(20, spacingMult)
      }

      const headlineLayout: TextRegionLayout = {
        x: safeMargins.left,
        y: currentTopY,
        width: contentWidth,
        height: 140,
        fontSize: resolveFontSize(54, fontScale),
        lineHeight: 1.25,
        maxLines: 3,
        align: storyAlign,
        color: textColorHex
      }

      const ctaHeight = 64
      const ctaY = canvasHeight - safeMargins.bottom - ctaHeight
      const ctaWidth = Math.min(340, contentWidth)
      const ctaButtonRect = {
        x: alignRectX(safeMargins.left, contentWidth, ctaWidth, storyAlign),
        y: ctaY,
        width: ctaWidth,
        height: ctaHeight,
        text: input.callToAction,
        fontSize: resolveFontSize(24, fontScale),
        backgroundColor: accentColorHex,
        textColor: ctaTextColorHex,
        borderRadius: 32
      }

      let bottomAnchorY = ctaY - scaleGap(20, spacingMult)
      let badgeRect: AdLayoutBoundingBoxes["badge"]
      if (resolvedBadgeText) {
        const badgeWidth = Math.min(contentWidth, Math.max(200, resolvedBadgeText.length * 14 + 40))
        badgeRect = {
          x: alignRectX(safeMargins.left, contentWidth, badgeWidth, storyAlign),
          y: bottomAnchorY - 44,
          width: badgeWidth,
          height: 44,
          text: resolvedBadgeText,
          fontSize: resolveFontSize(20, fontScale),
          backgroundColor: accentColorHex,
          textColor: ctaTextColorHex,
          borderRadius: 10
        }
        bottomAnchorY = badgeRect.y - scaleGap(18, spacingMult)
      }

      let descriptionLayout: TextRegionLayout | undefined
      let primaryTextLayout: TextRegionLayout
      let availableProductTop: number
      let availableProductBottom: number

      if (isStoryTopStack) {
        let topStackY = headlineLayout.y + headlineLayout.height + scaleGap(14, spacingMult)
        primaryTextLayout = {
          x: safeMargins.left,
          y: topStackY,
          width: contentWidth,
          height: 85,
          fontSize: resolveFontSize(26, fontScale),
          lineHeight: 1.35,
          maxLines: 3,
          align: storyAlign,
          color: secondaryTextColorHex
        }
        topStackY = primaryTextLayout.y + primaryTextLayout.height + scaleGap(14, spacingMult)
        if (includeDescription) {
          descriptionLayout = {
            x: safeMargins.left,
            y: topStackY,
            width: contentWidth,
            height: 65,
            fontSize: resolveFontSize(20, fontScale),
            lineHeight: 1.3,
            maxLines: 2,
            align: storyAlign,
            color: secondaryTextColorHex
          }
          topStackY = descriptionLayout.y + descriptionLayout.height
        }
        availableProductTop = topStackY + scaleGap(20, spacingMult)
        availableProductBottom = bottomAnchorY - scaleGap(10, spacingMult)
      } else {
        if (includeDescription) {
          const descHeight = 65
          descriptionLayout = {
            x: safeMargins.left,
            y: bottomAnchorY - descHeight,
            width: contentWidth,
            height: descHeight,
            fontSize: resolveFontSize(20, fontScale),
            lineHeight: 1.3,
            maxLines: 2,
            align: storyAlign,
            color: secondaryTextColorHex
          }
          bottomAnchorY = descriptionLayout.y - scaleGap(16, spacingMult)
        }

        const primaryTextHeight = 85
        primaryTextLayout = {
          x: safeMargins.left,
          y: bottomAnchorY - primaryTextHeight,
          width: contentWidth,
          height: primaryTextHeight,
          fontSize: resolveFontSize(26, fontScale),
          lineHeight: 1.35,
          maxLines: 3,
          align: storyAlign,
          color: secondaryTextColorHex
        }
        availableProductTop = headlineLayout.y + headlineLayout.height + scaleGap(25, spacingMult)
        availableProductBottom = primaryTextLayout.y - scaleGap(25, spacingMult)
      }

      const availableProductHeight = Math.max(80, availableProductBottom - availableProductTop)
      const rawProductW = assetDimensions?.product?.width || 800
      const rawProductH = assetDimensions?.product?.height || 800
      const storyProductBox = {
        x: safeMargins.left,
        y: availableProductTop,
        width: contentWidth,
        height: availableProductHeight
      }
      const productRect = buildProductElementLayout(
        styling,
        rawProductW,
        rawProductH,
        storyProductBox,
        "story",
        hasProductImage
      )

      elements = {
        canvas: { width: canvasWidth, height: canvasHeight },
        safeMargins,
        background: bgLayout,
        scrim: {
          x: 0,
          y: isStoryTopStack ? 0 : Math.round(canvasHeight * 0.45),
          width: canvasWidth,
          height: Math.round(canvasHeight * 0.55),
          direction: isStoryTopStack ? "top-to-bottom" : "bottom-to-top",
          ...(customScrimColor ? { color: customScrimColor } : {}),
          ...(customOverlayOpacity !== undefined ? { opacity: customOverlayOpacity } : {})
        },
        product: productRect,
        logo: logoRect,
        headline: headlineLayout,
        primaryText: primaryTextLayout,
        description: descriptionLayout,
        badge: badgeRect,
        ctaButton: ctaButtonRect
      }
      break
    }

    case "portrait":
    case "square":
    default: {
      // Square (1080x1080) and Portrait (1080x1350): Stacked Layout
      const placement = styling?.textPlacement
      const isTopCopy = placement === "top"
      const stackAlign: "left" | "center" | "right" =
        styling?.textAlign ||
        (placement === "center"
          ? "center"
          : placement === "right"
            ? "right"
            : "left")

      let currentTopY = safeMargins.top
      if (logoRect) {
        logoRect.x = alignRectX(safeMargins.left, contentWidth, logoRect.width, stackAlign)
        logoRect.y = safeMargins.top
        currentTopY = logoBottomY
      }

      const headlineFontSize = resolveFontSize(
        input.format === "portrait" ? 52 : 48,
        fontScale
      )
      const headlineLayout: TextRegionLayout = {
        x: safeMargins.left,
        y: currentTopY,
        width: contentWidth,
        height: input.format === "portrait" ? 130 : 120,
        fontSize: headlineFontSize,
        lineHeight: 1.25,
        maxLines: 2,
        align: stackAlign,
        color: textColorHex
      }

      // Bottom Area: CTA & Badge
      const ctaHeight = 58
      const ctaWidth = Math.min(300, Math.round(contentWidth * 0.5))
      const ctaY = canvasHeight - safeMargins.bottom - ctaHeight

      let badgeRect: AdLayoutBoundingBoxes["badge"]
      if (resolvedBadgeText) {
        const badgeWidth = Math.min(
          contentWidth - ctaWidth - 20,
          Math.max(160, resolvedBadgeText.length * 12 + 32)
        )
        badgeRect = {
          x: safeMargins.left,
          y: ctaY + 8,
          width: badgeWidth,
          height: 42,
          text: resolvedBadgeText,
          fontSize: resolveFontSize(19, fontScale),
          backgroundColor: accentColorHex,
          textColor: ctaTextColorHex,
          borderRadius: 8
        }
      }

      const defaultCtaX = canvasWidth - safeMargins.right - ctaWidth
      const effectiveCtaAlign =
        styling?.textAlign ||
        (placement === "center" || placement === "left" || placement === "right"
          ? stackAlign
          : undefined)
      const ctaX =
        !badgeRect && effectiveCtaAlign
          ? alignRectX(safeMargins.left, contentWidth, ctaWidth, effectiveCtaAlign)
          : defaultCtaX
      const ctaButtonRect = {
        x: ctaX,
        y: ctaY,
        width: ctaWidth,
        height: ctaHeight,
        text: input.callToAction,
        fontSize: resolveFontSize(22, fontScale),
        backgroundColor: accentColorHex,
        textColor: ctaTextColorHex,
        borderRadius: 29
      }

      let descriptionLayout: TextRegionLayout | undefined
      let primaryTextLayout: TextRegionLayout
      let availableProductTop: number
      let availableProductBottom: number

      if (isTopCopy) {
        let topY = headlineLayout.y + headlineLayout.height + scaleGap(10, spacingMult)
        const primaryTextHeight = input.format === "portrait" ? 76 : 72
        primaryTextLayout = {
          x: safeMargins.left,
          y: topY,
          width: contentWidth,
          height: primaryTextHeight,
          fontSize: resolveFontSize(24, fontScale),
          lineHeight: 1.35,
          maxLines: 2,
          align: stackAlign,
          color: secondaryTextColorHex
        }
        topY = primaryTextLayout.y + primaryTextLayout.height + scaleGap(10, spacingMult)
        if (includeDescription) {
          const descHeight = input.format === "portrait" ? 52 : 46
          descriptionLayout = {
            x: safeMargins.left,
            y: topY,
            width: contentWidth,
            height: descHeight,
            fontSize: resolveFontSize(
              input.format === "portrait" ? 18 : 17,
              fontScale
            ),
            lineHeight: 1.3,
            maxLines: 2,
            align: stackAlign,
            color: secondaryTextColorHex
          }
          topY = descriptionLayout.y + descriptionLayout.height
        }
        availableProductTop = topY + scaleGap(16, spacingMult)
        availableProductBottom = ctaY - scaleGap(16, spacingMult)
      } else {
        let bottomStackTopY = ctaY - scaleGap(16, spacingMult)
        if (includeDescription) {
          const descHeight = input.format === "portrait" ? 52 : 46
          descriptionLayout = {
            x: safeMargins.left,
            y: bottomStackTopY - descHeight,
            width: contentWidth,
            height: descHeight,
            fontSize: resolveFontSize(
              input.format === "portrait" ? 18 : 17,
              fontScale
            ),
            lineHeight: 1.3,
            maxLines: 2,
            align: stackAlign,
            color: secondaryTextColorHex
          }
          bottomStackTopY = descriptionLayout.y - scaleGap(12, spacingMult)
        }

        const primaryTextHeight = input.format === "portrait" ? 76 : 72
        primaryTextLayout = {
          x: safeMargins.left,
          y: bottomStackTopY - primaryTextHeight,
          width: contentWidth,
          height: primaryTextHeight,
          fontSize: resolveFontSize(24, fontScale),
          lineHeight: 1.35,
          maxLines: 2,
          align: stackAlign,
          color: secondaryTextColorHex
        }

        availableProductTop = headlineLayout.y + headlineLayout.height + scaleGap(20, spacingMult)
        availableProductBottom = primaryTextLayout.y - scaleGap(20, spacingMult)
      }

      const availableProductHeight = Math.max(80, availableProductBottom - availableProductTop)
      const rawProductW = assetDimensions?.product?.width || 800
      const rawProductH = assetDimensions?.product?.height || 800
      const middleProductBox = {
        x: safeMargins.left,
        y: availableProductTop,
        width: contentWidth,
        height: availableProductHeight
      }
      const productRect = buildProductElementLayout(
        styling,
        rawProductW,
        rawProductH,
        middleProductBox,
        input.format,
        hasProductImage
      )

      elements = {
        canvas: { width: canvasWidth, height: canvasHeight },
        safeMargins,
        background: bgLayout,
        scrim: {
          x: 0,
          y: isTopCopy ? 0 : Math.round(canvasHeight * 0.5),
          width: canvasWidth,
          height: Math.round(canvasHeight * 0.5),
          direction: isTopCopy ? "top-to-bottom" : "bottom-to-top",
          ...(customScrimColor ? { color: customScrimColor } : {}),
          ...(customOverlayOpacity !== undefined ? { opacity: customOverlayOpacity } : {})
        },
        product: productRect,
        logo: logoRect,
        headline: headlineLayout,
        primaryText: primaryTextLayout,
        description: descriptionLayout,
        badge: badgeRect,
        ctaButton: ctaButtonRect
      }
      break
    }
  }

  // Layer rendering sequence strictly controlled by engine
  const isProductBelowScrim = styling?.productLayer === "below-scrim"
  const layerOrder: AdComputedLayout["layerOrder"] = isProductBelowScrim
    ? [
        "background",
        "product",
        "scrim",
        "logo",
        "headline",
        "primaryText",
        "description",
        "badge",
        "ctaButton"
      ]
    : [
        "background",
        "scrim",
        "product",
        "logo",
        "headline",
        "primaryText",
        "description",
        "badge",
        "ctaButton"
      ]

  return {
    format: input.format,
    dimensions: { width: canvasWidth, height: canvasHeight },
    safeMargins,
    elements,
    layerOrder
  }
}
