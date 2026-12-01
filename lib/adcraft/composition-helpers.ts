import {
  AdCompositionInput,
  AdCompositionInputSchema,
  AdCompositionStyling,
  AdFormatName,
  AdVariation,
  AdVariationPresetKey,
  AdVariationSnapshot,
  GeneratedAdCopy
} from "@/types/adcraft"
import type {
  AdStudioAsset,
  AdStudioConfig,
  EditableAdCopy,
  GeneratedBackgroundItem
} from "./use-ad-studio"

export type AdExportFormat = "png" | "jpeg" | "webp"

export interface LastExportResult {
  format: AdExportFormat
  mimeType: string
  dimensions: { width: number; height: number }
  byteSize: number
  fileName: string
  exportedAt: string
}

export interface BatchExportSummary {
  exportedCount: number
  failedCount: number
  results: Array<{
    variationId: string
    variationName: string
    success: boolean
    fileName?: string
    error?: string
  }>
  exportedAt: string
}

export const DEFAULT_EXPORT_FORMAT: AdExportFormat = "png"
export const DEFAULT_EXPORT_QUALITY = 0.92

export const DEFAULT_COMPOSITION_STYLING: AdCompositionStyling = {
  textPlacement: "bottom",
  productPlacement: "center",
  productOffsetX: 0,
  productOffsetY: 0,
  productScale: 1,
  productOpacity: 1,
  productLayer: "above-scrim",
  productShadowEnabled: true,
  productShadowIntensity: 0.35,
  productShadowBlur: 28,
  productShadowOffsetX: 0,
  productShadowOffsetY: 14,
  productTreatment: "none",
  fontScale: 1,
  spacing: "normal",
  primaryColor: "#000000",
  accentColor: "#FF4500",
  textColor: "light",
  ctaTextColor: "#FFFFFF",
  backgroundColor: "#0F172A",
  useSolidBackground: false,
  showProduct: true,
  showLogo: true,
  showBadge: true,
  showDescription: true
}

export const PRODUCT_INTEGRATION_PRESET_KEYS = [
  "centered",
  "floating",
  "right-side",
  "large-hero",
  "compact"
] as const

export type ProductIntegrationPresetKey =
  (typeof PRODUCT_INTEGRATION_PRESET_KEYS)[number]

export interface ProductIntegrationPresetDefinition {
  id: ProductIntegrationPresetKey
  label: string
  description: string
  patch: Partial<AdCompositionStyling>
}

export const RESET_PRODUCT_STYLING_PATCH: Partial<AdCompositionStyling> = {
  productPlacement: "center",
  productAlign: undefined,
  productOffsetX: 0,
  productOffsetY: 0,
  productScale: 1,
  productOpacity: 1,
  productLayer: "above-scrim",
  productShadowEnabled: true,
  productShadowIntensity: 0.35,
  productShadowBlur: 28,
  productShadowOffsetX: 0,
  productShadowOffsetY: 14,
  productTreatment: "none"
}

export const PRODUCT_INTEGRATION_PRESETS: readonly ProductIntegrationPresetDefinition[] = [
  {
    id: "centered",
    label: "Centered Product",
    description: "Balanced studio framing centered in the safe creative space",
    patch: {
      productPlacement: "center",
      productAlign: "center",
      productOffsetX: 0,
      productOffsetY: 0,
      productScale: 1,
      productOpacity: 1,
      productLayer: "above-scrim",
      productShadowEnabled: true,
      productShadowIntensity: 0.35,
      productShadowBlur: 28,
      productShadowOffsetX: 0,
      productShadowOffsetY: 14,
      productTreatment: "none"
    }
  },
  {
    id: "floating",
    label: "Floating Product",
    description: "Elevated levitating cutout with soft ambient spotlight",
    patch: {
      productPlacement: "floating",
      productAlign: "center",
      productOffsetX: 0,
      productOffsetY: 0,
      productScale: 0.92,
      productOpacity: 1,
      productLayer: "above-scrim",
      productShadowEnabled: true,
      productShadowIntensity: 0.42,
      productShadowBlur: 36,
      productShadowOffsetX: 0,
      productShadowOffsetY: 22,
      productTreatment: "spotlight"
    }
  },
  {
    id: "right-side",
    label: "Right-Side Product",
    description: "Aligned right within the safe product zone for asymmetric balance",
    patch: {
      productPlacement: "right",
      productAlign: "right",
      productOffsetX: 0,
      productOffsetY: 0,
      productScale: 0.92,
      productOpacity: 1,
      productLayer: "above-scrim",
      productShadowEnabled: true,
      productShadowIntensity: 0.35,
      productShadowBlur: 26,
      productShadowOffsetX: -8,
      productShadowOffsetY: 12,
      productTreatment: "none"
    }
  },
  {
    id: "large-hero",
    label: "Large Hero Product",
    description: "Commanding showcase scale anchored by a studio pedestal shadow",
    patch: {
      productPlacement: "center",
      productAlign: "center",
      productOffsetX: 0,
      productOffsetY: 0,
      productScale: 1.2,
      productOpacity: 1,
      productLayer: "above-scrim",
      productShadowEnabled: true,
      productShadowIntensity: 0.45,
      productShadowBlur: 38,
      productShadowOffsetX: 0,
      productShadowOffsetY: 18,
      productTreatment: "pedestal-shadow"
    }
  },
  {
    id: "compact",
    label: "Compact Product",
    description: "Smaller low-profile framing preserving generous backdrop breathing room",
    patch: {
      productPlacement: "bottom",
      productAlign: "center",
      productOffsetX: 0,
      productOffsetY: 0,
      productScale: 0.68,
      productOpacity: 1,
      productLayer: "above-scrim",
      productShadowEnabled: true,
      productShadowIntensity: 0.28,
      productShadowBlur: 18,
      productShadowOffsetX: 0,
      productShadowOffsetY: 8,
      productTreatment: "none"
    }
  }
] as const

export function getProductIntegrationPresetPatch(
  presetId: ProductIntegrationPresetKey
): Partial<AdCompositionStyling> {
  const found = PRODUCT_INTEGRATION_PRESETS.find(p => p.id === presetId)
  return found ? { ...found.patch } : { ...RESET_PRODUCT_STYLING_PATCH }
}

export function findMatchingProductPreset(
  styling: AdCompositionStyling
): ProductIntegrationPresetKey | null {
  for (const preset of PRODUCT_INTEGRATION_PRESETS) {
    const p = preset.patch
    if (
      styling.productPlacement === p.productPlacement &&
      (styling.productAlign ?? "center") === (p.productAlign ?? "center") &&
      (styling.productOffsetX ?? 0) === (p.productOffsetX ?? 0) &&
      (styling.productOffsetY ?? 0) === (p.productOffsetY ?? 0) &&
      Math.abs((styling.productScale ?? 1) - (p.productScale ?? 1)) < 0.01 &&
      (styling.productTreatment ?? "none") === (p.productTreatment ?? "none") &&
      (styling.productLayer ?? "above-scrim") === (p.productLayer ?? "above-scrim")
    ) {
      return preset.id
    }
  }
  return null
}

export function getProductIntegrationHint(
  productImage: Pick<AdStudioAsset, "dataUrl" | "hasAlpha"> | null | undefined,
  styling: AdCompositionStyling
): string | null {
  if (!productImage?.dataUrl || styling.showProduct === false) {
    return null
  }
  if (
    styling.productLayer === "below-scrim" &&
    (styling.overlayOpacity ?? 0.78) >= 0.7
  ) {
    return "Product is layered behind a high-opacity scrim overlay. Reduce overlay opacity or switch layering to Above Scrim for sharper contrast."
  }
  if (
    productImage.hasAlpha === false &&
    (styling.productTreatment ?? "none") === "none"
  ) {
    return "Opaque image detected (no transparency channel). Try Studio Card framing or Ambient Spotlight for cleaner integration with your background."
  }
  return null
}

const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/

/**
 * Validates and normalizes a 3-digit or 6-digit hex color into uppercase #RRGGBB.
 */
export function normalizeHexColor(value: string | undefined): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!HEX_COLOR_REGEX.test(trimmed)) return null
  const raw = trimmed.slice(1)
  const full =
    raw.length === 3
      ? raw
          .split("")
          .map(ch => ch + ch)
          .join("")
      : raw
  return `#${full.toUpperCase()}`
}

function hexToRgbTuple(hex: string): [number, number, number] | null {
  const normalized = normalizeHexColor(hex)
  if (!normalized) return null
  const r = parseInt(normalized.slice(1, 3), 16)
  const g = parseInt(normalized.slice(3, 5), 16)
  const b = parseInt(normalized.slice(5, 7), 16)
  return [r, g, b]
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (channel: number) => {
    const srgb = channel / 255
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

/**
 * Computes WCAG contrast ratio between two hex colors (1 to 21).
 */
export function calculateHexContrastRatio(hexA: string, hexB: string): number | null {
  const rgbA = hexToRgbTuple(hexA)
  const rgbB = hexToRgbTuple(hexB)
  if (!rgbA || !rgbB) return null
  const lumA = relativeLuminance(rgbA)
  const lumB = relativeLuminance(rgbB)
  const lighter = Math.max(lumA, lumB)
  const darker = Math.min(lumA, lumB)
  return (lighter + 0.05) / (darker + 0.05)
}

/**
 * Suggests a high-contrast button text color (#FFFFFF or #111827) for an accent fill.
 */
export function deriveReadableCtaTextColor(accentHex: string): "#FFFFFF" | "#111827" {
  const darkRatio = calculateHexContrastRatio(accentHex, "#111827") ?? 0
  const lightRatio = calculateHexContrastRatio(accentHex, "#FFFFFF") ?? 0
  return darkRatio > lightRatio ? "#111827" : "#FFFFFF"
}

/**
 * Returns a gentle UI contrast warning when selected custom colors risk low legibility.
 */
export function getCompositionContrastWarning(
  styling: AdCompositionStyling
): string | null {
  const ctaText = styling.ctaTextColor || "#FFFFFF"
  const ctaRatio = calculateHexContrastRatio(styling.accentColor, ctaText)
  if (ctaRatio !== null && ctaRatio < 3) {
    return "CTA/Badge text and accent color have low contrast. Consider switching button text color or accent fill."
  }

  if (styling.useSolidBackground && styling.backgroundColor) {
    const textHex =
      styling.customTextColor ||
      (styling.textColor === "dark" ? "#1A1A1A" : "#FFFFFF")
    const bgRatio = calculateHexContrastRatio(styling.backgroundColor, textHex)
    if (bgRatio !== null && bgRatio < 3) {
      return "Text color has low contrast against the selected solid background color."
    }
  }

  return null
}

export function deriveBadgeTextFromConfig(
  config: Pick<AdStudioConfig, "price" | "offer">
): string {
  return [config.price?.trim(), config.offer?.trim()].filter(Boolean).join(" • ")
}

export function resolveInitialCompositionStyling(
  generatedCopy?: GeneratedAdCopy | null
): AdCompositionStyling {
  const suggestedPlacement = generatedCopy?.suggestedLayout?.productPlacement
  const suggestedTextPlacement = generatedCopy?.suggestedLayout?.textPlacement
  const paletteAccent = normalizeHexColor(
    generatedCopy?.suggestedLayout?.colorPaletteSuggestion?.[0]
  )
  const accentColor = paletteAccent || DEFAULT_COMPOSITION_STYLING.accentColor

  return {
    ...DEFAULT_COMPOSITION_STYLING,
    ...(suggestedPlacement ? { productPlacement: suggestedPlacement } : {}),
    ...(suggestedTextPlacement ? { textPlacement: suggestedTextPlacement } : {}),
    accentColor,
    ctaTextColor: deriveReadableCtaTextColor(accentColor)
  }
}

export interface BuildCompositionInputParams {
  config: Pick<
    AdStudioConfig,
    "format" | "productName" | "brandName" | "price" | "offer" | "callToAction"
  >
  editableCopy: EditableAdCopy
  badgeText?: string
  productImage?: Pick<AdStudioAsset, "dataUrl"> | null
  logoImage?: Pick<AdStudioAsset, "dataUrl"> | null
  selectedBackground?: Pick<GeneratedBackgroundItem, "visual"> | null
  styling?: Partial<AdCompositionStyling>
  outputFormat?: AdExportFormat
  quality?: number
}

/**
 * Builds an AdCompositionInput object from live AdCraft Studio state,
 * shared cleanly by both the live Canvas preview and file export renderer.
 */
export function buildAdCompositionInput(
  params: BuildCompositionInputParams
): { input: AdCompositionInput | null; error: string | null } {
  const backgroundUrl = params.selectedBackground?.visual?.dataUrl?.trim()
  if (!backgroundUrl) {
    return {
      input: null,
      error: "Select or generate a background image in Step 3 before composing."
    }
  }

  const headline = params.editableCopy.headline.trim()
  const primaryText = params.editableCopy.primaryText.trim()
  const description = params.editableCopy.description.trim()
  const callToAction =
    params.editableCopy.callToAction.trim() || params.config.callToAction.trim()

  const mergedStyling: AdCompositionStyling = {
    ...DEFAULT_COMPOSITION_STYLING,
    ...params.styling
  }

  const candidate = {
    format: params.config.format,
    backgroundImage: backgroundUrl,
    ...(params.productImage?.dataUrl?.trim()
      ? { productImage: params.productImage.dataUrl.trim() }
      : {}),
    ...(params.logoImage?.dataUrl?.trim()
      ? { logoImage: params.logoImage.dataUrl.trim() }
      : {}),
    headline,
    primaryText,
    ...(description ? { description } : {}),
    callToAction,
    ...(params.config.productName?.trim()
      ? { productName: params.config.productName.trim() }
      : {}),
    ...(params.config.brandName?.trim()
      ? { brandName: params.config.brandName.trim() }
      : {}),
    ...(params.config.price?.trim()
      ? { price: params.config.price.trim() }
      : {}),
    ...(params.config.offer?.trim()
      ? { offer: params.config.offer.trim() }
      : {}),
    ...(params.badgeText !== undefined ? { badgeText: params.badgeText.trim() } : {}),
    styling: mergedStyling,
    outputFormat: params.outputFormat ?? DEFAULT_EXPORT_FORMAT,
    quality: params.quality ?? DEFAULT_EXPORT_QUALITY
  }

  const parsed = AdCompositionInputSchema.safeParse(candidate)
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]
    return {
      input: null,
      error: firstIssue?.message || "Invalid advertisement composition settings"
    }
  }

  return {
    input: parsed.data,
    error: null
  }
}

export function buildAdExportFileName(
  productName: string | undefined,
  format: AdFormatName,
  dimensions: { width: number; height: number },
  outputFormat: AdExportFormat,
  variationName?: string,
  fallbackVariationSlug?: string
): string {
  const toSlug = (text: string, maxLen: number) =>
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, maxLen)

  const productSlug = toSlug(productName || "adcraft-creative", 48) || "adcraft-creative"
  let variationSlug = variationName ? toSlug(variationName, 32) : ""
  if (variationName !== undefined && variationName.trim() !== "" && !variationSlug) {
    variationSlug =
      (fallbackVariationSlug ? toSlug(fallbackVariationSlug, 32) : "") ||
      "variation"
  }
  const ext = outputFormat === "jpeg" ? "jpg" : outputFormat
  return variationSlug
    ? `${productSlug}-${variationSlug}-${format}-${dimensions.width}x${dimensions.height}.${ext}`
    : `${productSlug}-${format}-${dimensions.width}x${dimensions.height}.${ext}`
}

/**
 * Ensures unique filenames across multi-variation single and batch exports
 * when multiple variations share identical names or colliding slug prefixes.
 */
export function deduplicateExportFileName(
  fileName: string,
  usedNames: Set<string>
): string {
  const normalizedBase = fileName.toLowerCase()
  if (!usedNames.has(normalizedBase)) {
    usedNames.add(normalizedBase)
    return fileName
  }

  const dotIdx = fileName.lastIndexOf(".")
  const stem = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName
  const ext = dotIdx > 0 ? fileName.slice(dotIdx) : ""

  let suffix = 2
  while (true) {
    const candidate = `${stem}-${suffix}${ext}`
    const normalizedCandidate = candidate.toLowerCase()
    if (!usedNames.has(normalizedCandidate)) {
      usedNames.add(normalizedCandidate)
      return candidate
    }
    suffix++
  }
}

export function resolveVariationBadgeText(
  variation: Pick<AdVariation, "badgeText" | "badgeCustomized">,
  config: Pick<AdStudioConfig, "price" | "offer">
): string {
  return variation.badgeCustomized
    ? variation.badgeText
    : deriveBadgeTextFromConfig(config)
}

export function resolveVariationBackground(
  variation: Pick<AdVariation, "backgroundId">,
  generatedBackgrounds: GeneratedBackgroundItem[],
  selectedBackground: GeneratedBackgroundItem | null
): GeneratedBackgroundItem | null {
  if (variation.backgroundId) {
    const matched = generatedBackgrounds.find(bg => bg.id === variation.backgroundId)
    if (matched) return matched
  }
  return selectedBackground
}

/**
 * Builds and validates canvas composition input for a single variation,
 * resolving its variation-specific or shared background and badge text.
 */
export function buildVariationCompositionInput(params: {
  variation: AdVariation
  config: AdStudioConfig
  backgroundPrompt?: string
  productImage: AdStudioAsset
  logoImage: AdStudioAsset
  generatedBackgrounds: GeneratedBackgroundItem[]
  selectedBackground: GeneratedBackgroundItem | null
  outputFormat: AdExportFormat
  quality: number
}): { input: AdCompositionInput | null; error: string | null } {
  const bgItem = resolveVariationBackground(
    params.variation,
    params.generatedBackgrounds,
    params.selectedBackground
  )
  return buildAdCompositionInput({
    config: params.config,
    editableCopy: {
      headline: params.variation.headline,
      primaryText: params.variation.primaryText,
      description: params.variation.description,
      callToAction: params.variation.callToAction,
      backgroundPrompt: params.backgroundPrompt ?? ""
    },
    badgeText: resolveVariationBadgeText(params.variation, params.config),
    productImage: params.productImage,
    logoImage: params.logoImage,
    selectedBackground: bgItem,
    styling: params.variation.styling,
    outputFormat: params.outputFormat,
    quality: params.quality
  })
}

/**
 * Returns true if at least one variation in the list currently yields a valid
 * exportable composition input.
 */
export function hasAnyExportableVariation(params: {
  variations: AdVariation[]
  config: AdStudioConfig
  backgroundPrompt?: string
  productImage: AdStudioAsset
  logoImage: AdStudioAsset
  generatedBackgrounds: GeneratedBackgroundItem[]
  selectedBackground: GeneratedBackgroundItem | null
  outputFormat: AdExportFormat
  quality: number
}): boolean {
  return params.variations.some(
    variation =>
      buildVariationCompositionInput({
        ...params,
        variation
      }).input !== null
  )
}

export const VARIATION_PRESET_LABELS: Record<AdVariationPresetKey, string> = {
  minimal: "Minimal",
  bold: "Bold",
  promotional: "Promotional",
  editorial: "Editorial",
  custom: "Custom"
}

export const VARIATION_PRESET_DESCRIPTIONS: Record<AdVariationPresetKey, string> = {
  minimal: "Clean centered layout with relaxed whitespace and subtle overlay",
  bold: "High-impact oversized headline, tight framing, and punchy contrast",
  promotional: "Urgency-driven layout highlighting badge offers and strong CTA",
  editorial: "Refined magazine aesthetic with balanced gallery proportions",
  custom: "Custom campaign creative variation"
}

function resolvePaletteColor(
  palette: string[] | undefined,
  index: number,
  fallback: string
): string {
  if (!palette || palette.length === 0) return fallback
  const candidate = normalizeHexColor(palette[index])
  if (candidate) return candidate
  return fallback
}

function pickDistinctAlternative(
  alternatives: string[] | undefined,
  index: number,
  fallback: string
): string {
  if (!alternatives || alternatives.length === 0) return fallback
  const chosen = alternatives[index] || alternatives[0]
  const trimmed = chosen?.trim()
  return trimmed ? trimmed : fallback
}

export function buildPresetStyling(
  preset: AdVariationPresetKey,
  format: AdFormatName,
  generatedCopy: GeneratedAdCopy | null,
  hasDescription: boolean,
  hasBadgeText: boolean
): AdCompositionStyling {
  const base = resolveInitialCompositionStyling(generatedCopy)
  const palette = generatedCopy?.suggestedLayout?.colorPaletteSuggestion

  switch (preset) {
    case "minimal": {
      const accentColor = resolvePaletteColor(palette, 0, "#111827")
      return {
        ...DEFAULT_COMPOSITION_STYLING,
        textPlacement: format === "landscape" ? "left" : "center",
        textAlign: "center",
        productPlacement: "floating",
        productScale: 0.9,
        productTreatment: "spotlight",
        productShadowIntensity: 0.32,
        fontScale: 0.95,
        spacing: "relaxed",
        primaryColor: "#0F172A",
        overlayOpacity: 0.5,
        accentColor,
        ctaTextColor: deriveReadableCtaTextColor(accentColor),
        textColor: "light",
        showDescription: false,
        showBadge: false,
        showLogo: true,
        showProduct: true
      }
    }

    case "bold": {
      const accentColor = resolvePaletteColor(palette, 1, "#FF4500")
      return {
        ...DEFAULT_COMPOSITION_STYLING,
        textPlacement: format === "landscape" ? "left" : "top",
        textAlign: "left",
        productPlacement: "bottom",
        productScale: 1.05,
        productTreatment: "pedestal-shadow",
        productShadowIntensity: 0.45,
        fontScale: 1.08,
        spacing: "compact",
        primaryColor: "#000000",
        overlayOpacity: 0.85,
        accentColor,
        ctaTextColor: deriveReadableCtaTextColor(accentColor),
        textColor: "light",
        showDescription: hasDescription,
        showBadge: hasBadgeText,
        showLogo: true,
        showProduct: true
      }
    }

    case "promotional": {
      const accentColor = "#DC2626"
      return {
        ...DEFAULT_COMPOSITION_STYLING,
        textPlacement: "bottom",
        textAlign: "left",
        productPlacement: "floating",
        productScale: 0.95,
        fontScale: 1.0,
        spacing: "compact",
        primaryColor: "#111827",
        overlayOpacity: 0.9,
        accentColor,
        ctaTextColor: "#FFFFFF",
        textColor: "light",
        showDescription: hasDescription,
        showBadge: hasBadgeText,
        showLogo: true,
        showProduct: true
      }
    }

    case "editorial": {
      const accentColor = resolvePaletteColor(palette, 2, "#0F766E")
      return {
        ...DEFAULT_COMPOSITION_STYLING,
        textPlacement: format === "landscape" ? "right" : "top",
        textAlign: format === "landscape" ? "right" : "center",
        productPlacement: "bottom",
        productScale: 0.88,
        fontScale: 0.95,
        spacing: "relaxed",
        primaryColor: "#1E293B",
        overlayOpacity: 0.65,
        accentColor,
        ctaTextColor: deriveReadableCtaTextColor(accentColor),
        textColor: "light",
        showDescription: hasDescription,
        showBadge: false,
        showLogo: true,
        showProduct: true
      }
    }

    case "custom":
    default:
      return base
  }
}

export interface CreateVariationParams {
  id: string
  name?: string
  preset: AdVariationPresetKey
  config: Pick<
    AdStudioConfig,
    "format" | "price" | "offer" | "campaignObjective" | "callToAction"
  >
  generatedCopy: GeneratedAdCopy | null
  baseEditableCopy: Pick<
    EditableAdCopy,
    "headline" | "primaryText" | "description" | "callToAction"
  >
  badgeText?: string
  badgeCustomized?: boolean
  backgroundId?: string | null
  overrideStyling?: AdCompositionStyling
  preserveEmptyCopy?: boolean
}

export function createAdVariation({
  id,
  name,
  preset,
  config,
  generatedCopy,
  baseEditableCopy,
  badgeText,
  badgeCustomized = false,
  backgroundId = null,
  overrideStyling,
  preserveEmptyCopy = false
}: CreateVariationParams): AdVariation {
  const headlineBase = preserveEmptyCopy
    ? baseEditableCopy.headline
    : baseEditableCopy.headline || generatedCopy?.headline || ""
  const primaryBase = preserveEmptyCopy
    ? baseEditableCopy.primaryText
    : baseEditableCopy.primaryText || generatedCopy?.primaryText || ""
  const descriptionBase = preserveEmptyCopy
    ? baseEditableCopy.description
    : baseEditableCopy.description || generatedCopy?.description || ""
  const ctaBase = preserveEmptyCopy
    ? baseEditableCopy.callToAction
    : baseEditableCopy.callToAction ||
      generatedCopy?.callToAction ||
      config.callToAction ||
      "Learn More"

  const step1Badge = deriveBadgeTextFromConfig(config)
  const resolvedBadge =
    badgeText !== undefined ? badgeText : step1Badge

  let headline = headlineBase
  let primaryText = primaryBase
  const description = descriptionBase
  const callToAction = ctaBase
  let finalBadgeText = resolvedBadge
  let finalBadgeCustomized = badgeCustomized

  if (preset === "bold" && generatedCopy) {
    headline = pickDistinctAlternative(
      generatedCopy.headlineAlternatives,
      0,
      headlineBase
    )
    primaryText = pickDistinctAlternative(
      generatedCopy.copyAlternatives,
      0,
      primaryBase
    )
  } else if (preset === "promotional") {
    if (generatedCopy) {
      headline = pickDistinctAlternative(
        generatedCopy.headlineAlternatives,
        1,
        headlineBase
      )
    }
    if (!finalBadgeText && config.campaignObjective?.trim()) {
      finalBadgeText = config.campaignObjective.trim()
      finalBadgeCustomized = true
    }
  } else if (preset === "editorial" && generatedCopy) {
    primaryText = pickDistinctAlternative(
      generatedCopy.copyAlternatives,
      1,
      primaryBase
    )
  }

  const styling =
    overrideStyling ??
    buildPresetStyling(
      preset,
      config.format,
      generatedCopy,
      Boolean(description.trim()),
      Boolean(finalBadgeText.trim())
    )

  const initialSnapshot: AdVariationSnapshot = {
    headline,
    primaryText,
    description,
    callToAction,
    badgeText: finalBadgeText,
    badgeCustomized: finalBadgeCustomized,
    styling: { ...styling }
  }

  return {
    id,
    name:
      name ||
      (preset === "custom"
        ? "Variation"
        : VARIATION_PRESET_LABELS[preset]),
    preset,
    headline,
    primaryText,
    description,
    callToAction,
    badgeText: finalBadgeText,
    badgeCustomized: finalBadgeCustomized,
    styling,
    backgroundId,
    initialSnapshot,
    lastExportResult: null
  }
}

export function buildFourPresetVariations(params: {
  config: Pick<
    AdStudioConfig,
    "format" | "price" | "offer" | "campaignObjective" | "callToAction"
  >
  generatedCopy: GeneratedAdCopy | null
  baseEditableCopy: Pick<
    EditableAdCopy,
    "headline" | "primaryText" | "description" | "callToAction"
  >
  generatedBackgrounds?: GeneratedBackgroundItem[]
  selectedBackgroundId?: string | null
  idPrefix?: string
}): AdVariation[] {
  const bgs = params.generatedBackgrounds || []
  const resolveBg = (index: number): string | null => {
    if (bgs[index]?.id) return bgs[index].id
    return params.selectedBackgroundId ?? bgs[0]?.id ?? null
  }
  const prefix = params.idPrefix || `var-${Date.now()}`

  return [
    createAdVariation({
      id: `${prefix}-minimal`,
      name: "Variation 1 — Minimal",
      preset: "minimal",
      config: params.config,
      generatedCopy: params.generatedCopy,
      baseEditableCopy: params.baseEditableCopy,
      backgroundId: resolveBg(0)
    }),
    createAdVariation({
      id: `${prefix}-bold`,
      name: "Variation 2 — Bold",
      preset: "bold",
      config: params.config,
      generatedCopy: params.generatedCopy,
      baseEditableCopy: params.baseEditableCopy,
      backgroundId: resolveBg(1)
    }),
    createAdVariation({
      id: `${prefix}-promotional`,
      name: "Variation 3 — Promotional",
      preset: "promotional",
      config: params.config,
      generatedCopy: params.generatedCopy,
      baseEditableCopy: params.baseEditableCopy,
      backgroundId: resolveBg(2)
    }),
    createAdVariation({
      id: `${prefix}-editorial`,
      name: "Variation 4 — Editorial",
      preset: "editorial",
      config: params.config,
      generatedCopy: params.generatedCopy,
      baseEditableCopy: params.baseEditableCopy,
      backgroundId: resolveBg(3)
    })
  ]
}

