"use client"

import React, { FC, useMemo, useRef } from "react"
import {
  AD_FORMATS,
  AdCompositionInput,
  AdCompositionStyling,
  AdVariation,
  AdVariationPresetKey,
  CopyProvider,
  GeneratedAdCopy,
  ProductHorizontalAlign,
  ProductLayerOrder,
  ProductTreatment
} from "@/types/adcraft"
import {
  AdExportFormat,
  AdStudioAsset,
  AdStudioConfig,
  ALLOWED_IMAGE_TYPES,
  BatchExportSummary,
  EditableAdCopy,
  GeneratedBackgroundItem,
  LastExportResult
} from "@/lib/adcraft/use-ad-studio"
import {
  PRODUCT_INTEGRATION_PRESETS,
  RESET_PRODUCT_STYLING_PATCH,
  deriveReadableCtaTextColor,
  findMatchingProductPreset,
  getCompositionContrastWarning,
  getProductIntegrationHint,
  getProductIntegrationPresetPatch,
  hasAnyExportableVariation
} from "@/lib/adcraft/composition-helpers"
import { AdCanvasPreview } from "./ad-canvas-preview"
import { AdVariationManager } from "./ad-variation-manager"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card"
import {
  IconAlertCircle,
  IconArrowLeft,
  IconCheck,
  IconDownload,
  IconInfoCircle,
  IconLayout,
  IconLoader2,
  IconPalette,
  IconPhoto,
  IconRefresh,
  IconRestore,
  IconSparkles,
  IconTrash,
  IconTypography,
  IconUpload
} from "@tabler/icons-react"
import { cn } from "@/lib/utils"

export interface AdStudioComposeStepProps {
  config: AdStudioConfig
  generatedCopy: GeneratedAdCopy | null
  editableCopy: EditableAdCopy
  editableBadgeText: string
  productImage: AdStudioAsset
  logoImage: AdStudioAsset
  compositionStyling: AdCompositionStyling
  compositionInput: AdCompositionInput | null
  compositionInputError: string | null
  exportFormat: AdExportFormat
  exportQuality: number
  isExporting: boolean
  exportError: string | null
  lastExportResult: LastExportResult | null
  showInlinePreview?: boolean
  showInlineVariations?: boolean
  variations?: AdVariation[]
  activeVariationId?: string
  activeVariationName?: string
  generatedBackgrounds?: GeneratedBackgroundItem[]
  selectedBackground?: GeneratedBackgroundItem | null
  lastBatchExportSummary?: BatchExportSummary | null
  copyProvider?: CopyProvider
  copyModel?: string
  isGeneratingCopy?: boolean
  copyGenerationError?: string | null
  onCopyFieldChange: (field: keyof EditableAdCopy, value: string) => void
  onSelectHeadlineAlternative?: (headline: string) => void
  onSelectCopyAlternative?: (primaryText: string) => void
  onEditableBadgeTextChange: (value: string) => void
  onStyleChange: <K extends keyof AdCompositionStyling>(
    field: K,
    value: AdCompositionStyling[K]
  ) => void
  onStylePatch: (patch: Partial<AdCompositionStyling>) => void
  productImageError?: string | null
  onProductImageSelect?: (file: File) => Promise<boolean>
  onProductImageRemove?: () => void
  onRestoreCopyFromGenerated: () => void
  onResetCompositionStyling: () => void
  onExportFormatChange: (format: AdExportFormat) => void
  onExportQualityChange: (quality: number) => void
  onExportAd: (targetVariationId?: string) => Promise<boolean>
  onSelectVariation?: (variationId: string) => void
  onGeneratePresetVariations?: () => void
  onAddVariation?: (mode?: AdVariationPresetKey | "duplicate") => string | null
  onRenameVariation?: (variationId: string, name: string) => boolean
  onDeleteVariation?: (variationId: string) => boolean
  onRestoreVariation?: (variationId: string) => void
  onVariationBackgroundChange?: (
    variationId: string,
    backgroundId: string | null
  ) => void
  onRegenerateVariationCopyAI?: () => Promise<boolean>
  onExportAllVariations?: () => Promise<boolean>
  onPrevStep: () => void
}

const TEXT_PLACEMENT_OPTIONS: Array<{
  id: AdCompositionStyling["textPlacement"]
  label: string
}> = [
    { id: "bottom", label: "Bottom Stack" },
    { id: "top", label: "Top Stack" },
    { id: "center", label: "Centered" },
    { id: "left", label: "Left Column" },
    { id: "right", label: "Right Column" }
  ]

const PRODUCT_PLACEMENT_OPTIONS: Array<{
  id: AdCompositionStyling["productPlacement"]
  label: string
}> = [
    { id: "center", label: "Center" },
    { id: "floating", label: "Floating High" },
    { id: "bottom", label: "Lower" },
    { id: "right", label: "Right" }
  ]

const SPACING_OPTIONS: Array<{
  id: NonNullable<AdCompositionStyling["spacing"]>
  label: string
}> = [
    { id: "compact", label: "Compact" },
    { id: "normal", label: "Balanced" },
    { id: "relaxed", label: "Relaxed" }
  ]

const PRESET_ACCENT_SWATCHES = [
  "#FF4500",
  "#2563EB",
  "#16A34A",
  "#DC2626",
  "#7C3AED",
  "#111827"
]

const PRODUCT_SELECT_CLASS =
  "border-input bg-background ring-offset-background focus-visible:ring-ring flex h-8 w-full min-w-0 max-w-full rounded-md border px-2.5 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50"

const CHECKBOX_CLASS =
  "ring-offset-background focus-visible:ring-ring size-3.5 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"

const RANGE_SLIDER_CLASS =
  "accent-primary ring-offset-background focus-visible:ring-ring w-full cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"

const COLOR_INPUT_CLASS =
  "border-input ring-offset-background focus-visible:ring-ring h-8 w-10 cursor-pointer rounded border bg-transparent p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"

const PRESET_SWATCH_NAMES: Record<string, string> = {
  "#ff4500": "Flame Orange",
  "#2563eb": "Royal Blue",
  "#16a34a": "Emerald Green",
  "#dc2626": "Crimson Red",
  "#7c3aed": "Violet Purple",
  "#111827": "Charcoal Black"
}

function describeHexColorName(normalizedHex: string): string | null {
  const clean = normalizedHex.replace("#", "")
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map(ch => ch + ch)
          .join("")
      : clean
  if (!/^[0-9a-f]{6}$/i.test(full)) {
    return null
  }

  const r = parseInt(full.slice(0, 2), 16) / 255
  const g = parseInt(full.slice(2, 4), 16) / 255
  const b = parseInt(full.slice(4, 6), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  const lightness = (max + min) / 2
  const saturation =
    delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1))

  if (lightness >= 0.96) return "White"
  if (lightness <= 0.08) return "Black"
  if (saturation < 0.12) {
    if (lightness < 0.3) return "Dark Gray"
    if (lightness > 0.72) return "Light Gray"
    return "Gray"
  }

  let hue = 0
  if (max === r) {
    hue = ((g - b) / delta + (g < b ? 6 : 0)) * 60
  } else if (max === g) {
    hue = ((b - r) / delta + 2) * 60
  } else {
    hue = ((r - g) / delta + 4) * 60
  }

  let baseHue = "Red"
  if (hue >= 15 && hue < 42) baseHue = "Orange"
  else if (hue >= 42 && hue < 68) baseHue = "Yellow"
  else if (hue >= 68 && hue < 155) baseHue = "Green"
  else if (hue >= 155 && hue < 195) baseHue = "Teal"
  else if (hue >= 195 && hue < 255) baseHue = "Blue"
  else if (hue >= 255 && hue < 290) baseHue = "Purple"
  else if (hue >= 290 && hue < 345) baseHue = "Pink"

  if (lightness < 0.3) return `Dark ${baseHue}`
  if (lightness > 0.72) return `Light ${baseHue}`
  return baseHue
}

function formatSwatchTitle(hex: string): string {
  const trimmed = hex.trim()
  const lower = trimmed.toLowerCase()
  const expanded =
    /^#[0-9a-f]{3}$/i.test(lower)
      ? `#${lower[1]}${lower[1]}${lower[2]}${lower[2]}${lower[3]}${lower[3]}`
      : lower
  const named =
    PRESET_SWATCH_NAMES[expanded] || describeHexColorName(expanded)
  return named ? `${named} (${trimmed})` : trimmed
}

function formatDirectionalOffsetText(
  value: number,
  unit: "%" | "px",
  positiveDirection: string,
  negativeDirection: string,
  zeroSuffix?: string
): string {
  const unitLabel = unit === "px" ? " pixels" : "%"
  if (value === 0) {
    return zeroSuffix ? `0${unitLabel} (${zeroSuffix})` : `0${unitLabel}`
  }
  const direction = value > 0 ? positiveDirection : negativeDirection
  return `${Math.abs(value)}${unitLabel} ${direction}`
}

const CHECKERBOARD_THUMB_STYLE: React.CSSProperties = {
  backgroundImage:
    "linear-gradient(45deg, rgba(128,128,128,0.14) 25%, transparent 25%, transparent 75%, rgba(128,128,128,0.14) 75%), linear-gradient(45deg, rgba(128,128,128,0.14) 25%, transparent 25%, transparent 75%, rgba(128,128,128,0.14) 75%)",
  backgroundPosition: "0 0, 6px 6px",
  backgroundSize: "12px 12px"
}

function formatAssetBytes(bytes: number | null | undefined): string {
  if (!bytes) return "0 B"
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export const AdStudioComposeStep: FC<AdStudioComposeStepProps> = ({
  config,
  generatedCopy,
  editableCopy,
  editableBadgeText,
  productImage,
  logoImage,
  compositionStyling,
  compositionInput,
  compositionInputError,
  exportFormat,
  exportQuality,
  isExporting,
  exportError,
  lastExportResult,
  showInlinePreview = true,
  showInlineVariations = true,
  variations,
  activeVariationId,
  activeVariationName,
  generatedBackgrounds = [],
  selectedBackground = null,
  lastBatchExportSummary,
  copyProvider,
  copyModel,
  isGeneratingCopy = false,
  copyGenerationError,
  onCopyFieldChange,
  onSelectHeadlineAlternative,
  onSelectCopyAlternative,
  onEditableBadgeTextChange,
  onStyleChange,
  onStylePatch,
  productImageError = null,
  onProductImageSelect,
  onProductImageRemove,
  onRestoreCopyFromGenerated,
  onResetCompositionStyling,
  onExportFormatChange,
  onExportQualityChange,
  onExportAd,
  onSelectVariation,
  onGeneratePresetVariations,
  onAddVariation,
  onRenameVariation,
  onDeleteVariation,
  onRestoreVariation,
  onVariationBackgroundChange,
  onRegenerateVariationCopyAI,
  onExportAllVariations,
  onPrevStep
}) => {
  const productUploadRef = useRef<HTMLInputElement | null>(null)
  const formatMeta = AD_FORMATS[config.format]
  const contrastWarning = getCompositionContrastWarning(compositionStyling)
  const suggestedSwatches =
    generatedCopy?.suggestedLayout?.colorPaletteSuggestion?.length
      ? generatedCopy.suggestedLayout.colorPaletteSuggestion
      : []
  const accentSwatches = Array.from(
    new Set([...suggestedSwatches, ...PRESET_ACCENT_SWATCHES])
  ).slice(0, 8)

  const currentProductScale = compositionStyling.productScale ?? 1
  const currentProductOffsetX = compositionStyling.productOffsetX ?? 0
  const currentProductOffsetY = compositionStyling.productOffsetY ?? 0
  const currentProductOpacity = compositionStyling.productOpacity ?? 1
  const currentProductLayer: ProductLayerOrder =
    compositionStyling.productLayer ?? "above-scrim"
  const currentProductTreatment: ProductTreatment =
    compositionStyling.productTreatment ?? "none"
  const isProductShadowEnabled = compositionStyling.productShadowEnabled !== false
  const currentShadowIntensity = compositionStyling.productShadowIntensity ?? 0.35
  const currentShadowBlur = compositionStyling.productShadowBlur ?? 28
  const currentShadowOffsetX = compositionStyling.productShadowOffsetX ?? 0
  const currentShadowOffsetY = compositionStyling.productShadowOffsetY ?? 14
  const matchedProductPreset = findMatchingProductPreset(compositionStyling)
  const productIntegrationHint = getProductIntegrationHint(
    productImage,
    compositionStyling
  )
  const currentFontScale = compositionStyling.fontScale ?? 1
  const currentOverlayOpacity = compositionStyling.overlayOpacity
  const showDescription = compositionStyling.showDescription !== false
  const showBadge = compositionStyling.showBadge !== false
  const showProduct = compositionStyling.showProduct !== false
  const showLogo = compositionStyling.showLogo !== false
  const hasExportableVariation = useMemo(() => {
    if (variations && variations.length > 0) {
      return hasAnyExportableVariation({
        variations,
        config,
        backgroundPrompt: editableCopy.backgroundPrompt,
        productImage,
        logoImage,
        generatedBackgrounds,
        selectedBackground,
        outputFormat: exportFormat,
        quality: exportQuality
      })
    }
    return !compositionInputError
  }, [
    compositionInputError,
    config,
    editableCopy.backgroundPrompt,
    exportFormat,
    exportQuality,
    generatedBackgrounds,
    logoImage,
    productImage,
    selectedBackground,
    variations
  ])

  return (
    <div className="ad-properties-container space-y-3.5">
      {/* Active Variation & Context Bar */}
      <div
        data-testid="step4-context-bar"
        className="border-border bg-secondary/45 space-y-1.5 rounded-lg border px-3.5 py-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="gold" className="text-xs font-medium">
              Step 4 of 4
            </Badge>
            {activeVariationName && (
              <Badge
                variant="blue"
                data-testid="active-variation-badge"
                className="max-w-full truncate text-xs font-medium"
              >
                Editing: {activeVariationName}
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onRestoreVariation && activeVariationId && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onRestoreVariation(activeVariationId)}
                className="h-8 gap-1.5 text-xs"
              >
                <IconRestore aria-hidden="true" className="size-3.5" />
                Restore Original Variation
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onPrevStep}
            >
              <IconArrowLeft aria-hidden="true" className="mr-1.5 size-3.5" />
              Back to Background Generation
            </Button>
          </div>
        </div>
        <div>
          <p className="text-foreground text-sm font-semibold tracking-tight">
            Edit, Refine & Export Advertisement
          </p>
          <p className="text-muted-foreground mt-0.5 text-xs">
            Compare variations, fine-tune copy, placement, layout spacing, and colors directly on your composed creative without regenerating AI assets.
          </p>
        </div>
      </div>

      {/* Multiple Ad Variations Manager */}
      {showInlineVariations &&
        variations &&
        activeVariationId &&
        onSelectVariation &&
        onGeneratePresetVariations &&
        onAddVariation &&
        onRenameVariation &&
        onDeleteVariation &&
        onRestoreVariation && (
          <AdVariationManager
            variations={variations}
            activeVariationId={activeVariationId}
            config={config}
            productImage={productImage}
            logoImage={logoImage}
            generatedBackgrounds={generatedBackgrounds}
            selectedBackground={selectedBackground}
            exportFormat={exportFormat}
            exportQuality={exportQuality}
            isExporting={isExporting}
            lastBatchExportSummary={lastBatchExportSummary}
            copyProvider={copyProvider}
            copyModel={copyModel}
            isGeneratingCopy={isGeneratingCopy}
            copyGenerationError={copyGenerationError}
            onSelectVariation={onSelectVariation}
            onGeneratePresetVariations={onGeneratePresetVariations}
            onAddVariation={onAddVariation}
            onRenameVariation={onRenameVariation}
            onDeleteVariation={onDeleteVariation}
            onRestoreVariation={onRestoreVariation}
            onVariationBackgroundChange={onVariationBackgroundChange}
            onRegenerateVariationCopyAI={onRegenerateVariationCopyAI}
            onExportVariation={onExportAd}
            onExportAllVariations={onExportAllVariations}
          />
        )}

      {/* Optional Embedded Preview (for standalone renders or narrow viewports) */}
      {showInlinePreview && (
        <Card className="border-border bg-card shadow-surface overflow-hidden">
          <CardHeader className="border-border/70 border-b pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base font-semibold tracking-tight">
                Live Canvas Preview
              </CardTitle>
              <Badge variant="outline" className="font-mono text-xs">
                {formatMeta.width} × {formatMeta.height} px
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            <AdCanvasPreview
              compositionInput={compositionInput}
              compositionInputError={compositionInputError}
            />
          </CardContent>
        </Card>
      )}

      {/* 1. Export & Download (Immediately accessible above the fold in Step 4) */}
      <Card
        data-testid="step4-export-card"
        className="border-border bg-card shadow-surface overflow-hidden"
      >
        <CardHeader className="border-border/70 border-b px-4 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base font-semibold tracking-tight">
              Export Edited Advertisement
            </CardTitle>
            <Badge variant="blue" className="font-mono text-xs font-medium">
              {formatMeta.width} × {formatMeta.height} px
            </Badge>
          </div>
          <CardDescription className="text-xs">
            Renders all your text, layout, placement, and appearance edits through the AdCraft Canvas engine and downloads immediately.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5 px-4 pb-3 pt-2.5">
          <div className="ad-prop-grid-2">
            <div className="min-w-0 space-y-1">
              <Label htmlFor="compose-exportFormat" className="text-xs font-semibold">
                Export Image Format
              </Label>
              <select
                id="compose-exportFormat"
                value={exportFormat}
                onChange={e =>
                  onExportFormatChange(e.target.value as AdExportFormat)
                }
                className="border-input bg-card text-foreground shadow-surface ring-offset-background focus-visible:ring-ring flex h-8 w-full min-w-0 max-w-full rounded-md border px-2.5 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              >
                <option value="png">PNG (Lossless Best Quality)</option>
                <option value="jpeg">JPEG (Smaller File Size)</option>
                <option value="webp">WebP (Modern Web Optimized)</option>
              </select>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="compose-exportQuality"
                  className="text-xs font-semibold"
                >
                  Compression Quality
                </Label>
                <span className="font-mono text-[11px]">
                  {exportFormat === "png"
                    ? "Lossless (100%)"
                    : `${Math.round(exportQuality * 100)}%`}
                </span>
              </div>
              <input
                id="compose-exportQuality"
                type="range"
                min={0.7}
                max={1.0}
                step={0.02}
                value={exportQuality}
                aria-valuetext={
                  exportFormat === "png"
                    ? "Lossless (100%)"
                    : `${Math.round(exportQuality * 100)}%`
                }
                disabled={exportFormat === "png"}
                onChange={e =>
                  onExportQualityChange(Number(e.target.value))
                }
                className={RANGE_SLIDER_CLASS}
              />
            </div>
          </div>

          {exportError && (
            <div
              role="alert"
              className="border-destructive/40 bg-destructive/10 text-destructive flex items-start gap-2 rounded-lg border p-2.5 text-xs"
            >
              <IconAlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <div className="min-w-0">
                <p className="font-semibold">Export Failed</p>
                <p className="text-muted-foreground mt-0.5 break-words">{exportError}</p>
              </div>
            </div>
          )}

          {lastExportResult && !exportError && (
            <div
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className="flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-2.5 text-xs text-emerald-900"
            >
              <div className="flex min-w-0 items-start gap-2">
                <IconCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-700" />
                <span className="min-w-0 break-words">
                  Downloaded{" "}
                  <strong className="break-all font-mono">
                    {lastExportResult.fileName}
                  </strong>{" "}
                  ({lastExportResult.dimensions.width} ×{" "}
                  {lastExportResult.dimensions.height},{" "}
                  {Math.max(1, Math.round(lastExportResult.byteSize / 1024))} KB)
                </span>
              </div>
            </div>
          )}

          <div className="border-border/70 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onPrevStep}
              className="h-8 px-2.5 text-xs"
            >
              <IconArrowLeft aria-hidden="true" className="mr-1.5 size-3.5" />
              Back to Background Generation
            </Button>
            <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
              {variations &&
                variations.length > 1 &&
                onExportAllVariations && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={
                      isExporting || isGeneratingCopy || !hasExportableVariation
                    }
                    onClick={() => onExportAllVariations()}
                    className="h-8 w-full gap-1.5 text-xs sm:w-auto"
                  >
                    {isExporting ? (
                      <IconLoader2
                        aria-hidden="true"
                        className="size-3.5 animate-spin"
                      />
                    ) : (
                      <IconDownload aria-hidden="true" className="size-3.5" />
                    )}
                    Export All ({variations.length})
                  </Button>
                )}
              <Button
                type="button"
                size="sm"
                disabled={
                  isExporting ||
                  isGeneratingCopy ||
                  Boolean(compositionInputError)
                }
                onClick={() => onExportAd()}
                className="h-auto min-h-8 w-full gap-1.5 whitespace-normal py-1.5 text-center text-xs font-semibold sm:w-auto"
              >
                {isExporting ? (
                  <>
                    <IconLoader2
                      aria-hidden="true"
                      className="size-3.5 animate-spin"
                    />
                    Rendering & Exporting...
                  </>
                ) : (
                  <>
                    <IconDownload
                      aria-hidden="true"
                      className="text-brand-gold size-3.5"
                    />
                    Export & Download Advertisement
                  </>
                )}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 2. Edit Advertisement Text */}
      <Card className="border-border bg-card shadow-surface overflow-hidden">
        <CardHeader className="border-border/70 border-b px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <IconTypography
                aria-hidden="true"
                className="text-brand-blue-strong size-4"
              />
              <CardTitle className="text-base font-semibold tracking-tight">
                Advertisement Copy & Messaging
              </CardTitle>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRestoreCopyFromGenerated}
              className="h-7 gap-1 text-xs"
            >
              <IconRestore aria-hidden="true" className="size-3.5" />
              Restore AI Copy
            </Button>
          </div>
          <CardDescription className="text-xs">
            Edits update the Canvas creative immediately while keeping your generated copy and background intact.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3.5 px-4 pb-4 pt-3.5">
          {/* Headline */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="compose-headline" className="text-xs font-semibold">
                Headline{" "}
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </Label>
              <span
                className={cn(
                  "text-[11px]",
                  editableCopy.headline.trim().length === 0
                    ? "text-destructive font-semibold"
                    : "text-muted-foreground"
                )}
              >
                {editableCopy.headline.length}/150
              </span>
            </div>
            <Input
              id="compose-headline"
              value={editableCopy.headline}
              maxLength={150}
              aria-required="true"
              onChange={e => onCopyFieldChange("headline", e.target.value)}
              placeholder="Enter crisp advertisement headline..."
            />
            {generatedCopy?.headlineAlternatives &&
              generatedCopy.headlineAlternatives.length > 0 &&
              onSelectHeadlineAlternative && (
                <fieldset className="space-y-1 pt-1">
                  <legend className="text-muted-foreground text-[11px] font-medium">
                    Headline Alternatives
                  </legend>
                  <div className="flex flex-wrap gap-1.5">
                    {generatedCopy.headlineAlternatives.map((alt, idx) => {
                      const isSelected = editableCopy.headline === alt
                      return (
                        <button
                          key={idx}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => onSelectHeadlineAlternative(alt)}
                          className={cn(
                            "ring-offset-background focus-visible:ring-ring rounded border px-2 py-0.5 text-left text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                            isSelected
                              ? "border-brand-gold bg-brand-gold-subtle/70 text-foreground shadow-surface font-medium"
                              : "border-border bg-secondary/40 text-muted-foreground hover:border-brand-blue/50 hover:text-foreground"
                          )}
                        >
                          {alt}
                        </button>
                      )
                    })}
                  </div>
                </fieldset>
              )}
          </div>

          {/* Primary Text */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="compose-primaryText" className="text-xs font-semibold">
                Primary Text{" "}
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </Label>
              <span className="text-muted-foreground text-[11px]">
                {editableCopy.primaryText.length}/600
              </span>
            </div>
            <textarea
              id="compose-primaryText"
              aria-label="Primary Text"
              aria-required="true"
              value={editableCopy.primaryText}
              maxLength={600}
              rows={3}
              onChange={e => onCopyFieldChange("primaryText", e.target.value)}
              placeholder="Supporting ad body text..."
              className="border-input bg-card shadow-surface ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex min-h-[72px] w-full rounded-md border px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            />
            {generatedCopy?.copyAlternatives &&
              generatedCopy.copyAlternatives.length > 0 &&
              onSelectCopyAlternative && (
                <fieldset className="space-y-1 pt-1">
                  <legend className="text-muted-foreground text-[11px] font-medium">
                    Primary Text Alternatives
                  </legend>
                  <div className="flex flex-wrap gap-1.5">
                    {generatedCopy.copyAlternatives.map((alt, idx) => {
                      const isSelected = editableCopy.primaryText === alt
                      return (
                        <button
                          key={idx}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => onSelectCopyAlternative(alt)}
                          className={cn(
                            "ring-offset-background focus-visible:ring-ring rounded border px-2 py-0.5 text-left text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                            isSelected
                              ? "border-brand-gold bg-brand-gold-subtle/70 text-foreground shadow-surface font-medium"
                              : "border-border bg-secondary/40 text-muted-foreground hover:border-brand-blue/50 hover:text-foreground"
                          )}
                        >
                          {alt}
                        </button>
                      )
                    })}
                  </div>
                </fieldset>
              )}
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Label htmlFor="compose-description" className="text-xs font-semibold">
                  Supporting Description
                </Label>
                <label
                  htmlFor="compose-showDescription"
                  className="text-muted-foreground flex cursor-pointer items-center gap-1.5 text-[11px]"
                >
                  <input
                    id="compose-showDescription"
                    type="checkbox"
                    aria-label="Show Supporting Description"
                    checked={showDescription}
                    onChange={e =>
                      onStyleChange("showDescription", e.target.checked)
                    }
                    className={CHECKBOX_CLASS}
                  />
                  <span aria-hidden="true">Show</span>
                </label>
              </div>
              <span className="text-muted-foreground text-[11px]">
                {editableCopy.description.length}/350
              </span>
            </div>
            <textarea
              id="compose-description"
              aria-label="Supporting Description"
              value={editableCopy.description}
              maxLength={350}
              rows={2}
              disabled={!showDescription}
              onChange={e => onCopyFieldChange("description", e.target.value)}
              placeholder="Optional subtext or key feature highlight..."
              className="border-input bg-card shadow-surface ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex min-h-[56px] w-full rounded-md border px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>

          {/* Promotional Badge & CTA */}
          <div className="ad-prop-grid-2 border-border/70 border-t pt-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="compose-badgeText" className="text-xs font-semibold">
                  Promotional Badge Text
                </Label>
                <label
                  htmlFor="compose-showBadge"
                  className="text-muted-foreground flex cursor-pointer items-center gap-1.5 text-[11px]"
                >
                  <input
                    id="compose-showBadge"
                    type="checkbox"
                    aria-label="Show Promotional Badge"
                    checked={showBadge}
                    onChange={e => onStyleChange("showBadge", e.target.checked)}
                    className={CHECKBOX_CLASS}
                  />
                  <span aria-hidden="true">Show</span>
                </label>
              </div>
              <Input
                id="compose-badgeText"
                value={editableBadgeText}
                maxLength={120}
                disabled={!showBadge}
                onChange={e => onEditableBadgeTextChange(e.target.value)}
                placeholder="e.g., $199 • 20% OFF"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="compose-cta" className="text-xs font-semibold">
                  Call to Action (CTA){" "}
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </Label>
                <span className="text-muted-foreground text-[11px]">
                  {editableCopy.callToAction.length}/60
                </span>
              </div>
              <Input
                id="compose-cta"
                value={editableCopy.callToAction}
                maxLength={60}
                aria-required="true"
                onChange={e => onCopyFieldChange("callToAction", e.target.value)}
                placeholder="e.g., Shop Now"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 2. Layout & Placement Controls */}
      <Card className="border-border bg-card shadow-surface overflow-hidden">
        <CardHeader className="border-border/70 border-b px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <IconLayout
                aria-hidden="true"
                className="text-brand-blue-strong size-4"
              />
              <CardTitle className="text-base font-semibold tracking-tight">
                Layout, Placement & Spacing
              </CardTitle>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onResetCompositionStyling}
              className="h-7 gap-1 text-xs"
            >
              <IconRefresh aria-hidden="true" className="size-3.5" />
              Reset Layout & Colors
            </Button>
          </div>
          <CardDescription className="text-xs">
            Adjust text block position, alignment, product framing, and spacing safely inside {formatMeta.label} margins.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3.5 px-4 pb-4 pt-3.5">
          {/* Text Placement */}
          <fieldset className="space-y-1.5">
            <legend className="text-foreground text-xs font-semibold">
              Text Block Placement
            </legend>
            <div className="flex flex-wrap gap-2">
              {TEXT_PLACEMENT_OPTIONS.map(opt => {
                const selected = compositionStyling.textPlacement === opt.id
                return (
                  <label
                    key={opt.id}
                    className={cn(
                      "focus-within:ring-ring focus-within:ring-offset-background relative inline-flex cursor-pointer items-center rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors focus-within:ring-2 focus-within:ring-offset-1",
                      selected
                        ? "border-brand-gold bg-brand-gold-subtle/70 text-foreground shadow-surface"
                        : "border-border bg-card text-muted-foreground hover:border-brand-blue/50 hover:text-foreground"
                    )}
                  >
                    <input
                      type="radio"
                      name="compose-text-placement"
                      value={opt.id}
                      checked={selected}
                      onChange={() => onStyleChange("textPlacement", opt.id)}
                      className="sr-only"
                    />
                    {opt.label}
                  </label>
                )
              })}
            </div>
          </fieldset>

          {/* Text Alignment & Layout Spacing */}
          <div className="ad-prop-grid-2 border-border/70 border-t pt-4">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="compose-textAlign" className="text-xs font-semibold">
                Text Alignment
              </Label>
              <select
                id="compose-textAlign"
                value={compositionStyling.textAlign ?? "auto"}
                onChange={e =>
                  onStyleChange(
                    "textAlign",
                    e.target.value === "auto"
                      ? undefined
                      : (e.target.value as "left" | "center" | "right")
                  )
                }
                className="border-input bg-card text-foreground shadow-surface ring-offset-background focus-visible:ring-ring flex h-9 w-full min-w-0 max-w-full rounded-md border px-3 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              >
                <option value="auto">Auto (Format Default)</option>
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </div>

            <fieldset className="space-y-1.5">
              <legend className="text-foreground text-xs font-semibold">
                Spacing Density
              </legend>
              <div className="flex flex-wrap gap-2">
                {SPACING_OPTIONS.map(opt => {
                  const selected =
                    (compositionStyling.spacing ?? "normal") === opt.id
                  return (
                    <label
                      key={opt.id}
                      className={cn(
                        "focus-within:ring-ring focus-within:ring-offset-background relative inline-flex cursor-pointer items-center rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors focus-within:ring-2 focus-within:ring-offset-1",
                        selected
                          ? "border-brand-gold bg-brand-gold-subtle/70 text-foreground shadow-surface"
                          : "border-border bg-card text-muted-foreground hover:border-brand-blue/50 hover:text-foreground"
                      )}
                    >
                      <input
                        type="radio"
                        name="compose-spacing"
                        value={opt.id}
                        checked={selected}
                        onChange={() => onStyleChange("spacing", opt.id)}
                        className="sr-only"
                      />
                      {opt.label}
                    </label>
                  )
                })}
              </div>
            </fieldset>
          </div>

          {/* Optional Brand Logo Visibility */}
          {logoImage.dataUrl && (
            <div className="border-border bg-secondary/50 flex items-center justify-between rounded-lg border px-3.5 py-2.5">
              <span className="text-foreground text-xs font-semibold">
                Brand Logo Visibility
              </span>
              <label
                htmlFor="compose-showLogo"
                className="text-muted-foreground flex cursor-pointer items-center gap-1.5 text-xs"
              >
                <input
                  id="compose-showLogo"
                  type="checkbox"
                  checked={showLogo}
                  onChange={e => onStyleChange("showLogo", e.target.checked)}
                  className={CHECKBOX_CLASS}
                />
                Show Logo
              </label>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2b. Product Image Integration & Styling */}
      <Card
        data-testid="product-integration-card"
        className="border-border bg-card shadow-surface overflow-hidden"
      >
        <CardHeader className="border-border/70 border-b px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <IconPhoto
                aria-hidden="true"
                className="text-brand-blue-strong size-4"
              />
              <CardTitle className="text-base font-semibold tracking-tight">
                Product Image Integration & Styling
              </CardTitle>
            </div>
            {productImage.dataUrl && (
              <div className="flex items-center gap-3">
                <label
                  htmlFor="compose-showProduct"
                  className="text-muted-foreground flex cursor-pointer items-center gap-1.5 text-xs"
                >
                  <input
                    id="compose-showProduct"
                    type="checkbox"
                    checked={showProduct}
                    onChange={e =>
                      onStyleChange("showProduct", e.target.checked)
                    }
                    className={CHECKBOX_CLASS}
                  />
                  Show Product
                </label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onStylePatch(RESET_PRODUCT_STYLING_PATCH)}
                  className="h-7 gap-1 text-xs"
                >
                  <IconRefresh aria-hidden="true" className="size-3.5" />
                  Reset Product
                </Button>
              </div>
            )}
          </div>
          <CardDescription className="text-xs">
            Position, scale, layer, and integrate your product cutout cleanly inside {formatMeta.label} safe margins without touching copy or regenerating backgrounds.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3.5 px-4 pb-4 pt-3.5">
          {onProductImageSelect && (
            <input
              ref={productUploadRef}
              type="file"
              accept={ALLOWED_IMAGE_TYPES.join(",")}
              aria-label="Product image upload input"
              aria-hidden="true"
              tabIndex={-1}
              className="hidden"
              onChange={e => {
                if (e.target.files?.[0]) {
                  onProductImageSelect(e.target.files[0])
                  e.target.value = ""
                }
              }}
            />
          )}

          {productImageError && (
            <div
              role="alert"
              className="border-destructive/40 bg-destructive/10 text-destructive flex items-start gap-2 rounded-lg border p-2.5 text-xs"
            >
              <IconAlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <span>{productImageError}</span>
            </div>
          )}

          {productImage.dataUrl ? (
            <>
              {/* Current Product Asset Bar (Preview, Dimensions, Replace, Remove) */}
              <div className="border-border bg-secondary/50 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    data-testid="compose-product-preview-thumb"
                    style={CHECKERBOARD_THUMB_STYLE}
                    className="border-border bg-card shadow-surface relative size-12 shrink-0 overflow-hidden rounded-md border"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={productImage.dataUrl}
                      alt="Selected product asset"
                      className="size-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-xs font-semibold">
                      {productImage.name || "Product Image"}
                    </p>
                    <p className="text-muted-foreground text-[11px]">
                      {formatAssetBytes(productImage.size)}
                      {productImage.width && productImage.height
                        ? ` • ${productImage.width} × ${productImage.height} px`
                        : ""}
                    </p>
                    {typeof productImage.hasAlpha === "boolean" && (
                      <Badge
                        variant="outline"
                        className="h-4 px-1.5 text-[10px] font-normal"
                      >
                        {productImage.hasAlpha
                          ? "Transparent Cutout"
                          : "Opaque Photo"}
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {onProductImageSelect && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => productUploadRef.current?.click()}
                      className="h-7 gap-1 text-[11px]"
                    >
                      <IconUpload aria-hidden="true" className="size-3" />
                      Replace Image
                    </Button>
                  )}
                  {onProductImageRemove && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={onProductImageRemove}
                      className="text-destructive hover:bg-destructive/10 h-7 gap-1 text-[11px]"
                    >
                      <IconTrash aria-hidden="true" className="size-3" />
                      Remove Image
                    </Button>
                  )}
                </div>
              </div>

              {/* Product Integration Presets */}
              <fieldset className="space-y-1.5">
                <legend className="flex items-center gap-1.5 text-xs font-semibold">
                  <IconSparkles
                    aria-hidden="true"
                    className="text-brand-gold-text size-3.5"
                  />
                  <span>Product Integration Presets</span>
                </legend>
                <div className="flex flex-wrap gap-1.5">
                  {PRODUCT_INTEGRATION_PRESETS.map(preset => {
                    const isSelected = matchedProductPreset === preset.id
                    return (
                      <Button
                        key={preset.id}
                        type="button"
                        size="sm"
                        variant={isSelected ? "default" : "outline"}
                        aria-pressed={isSelected}
                        disabled={!showProduct}
                        title={preset.description}
                        onClick={() =>
                          onStylePatch(getProductIntegrationPresetPatch(preset.id))
                        }
                        className="h-7 px-2.5 text-[11px]"
                      >
                        {preset.label}
                      </Button>
                    )
                  })}
                </div>
              </fieldset>

              {/* Positioning, Alignment & Scale */}
              <div className="ad-prop-grid-2 border-border/70 border-t pt-4">
                <fieldset className="space-y-1.5">
                  <legend className="text-muted-foreground text-[11px] font-medium">
                    Product Position
                  </legend>
                  <div className="flex flex-wrap gap-1.5">
                    {PRODUCT_PLACEMENT_OPTIONS.map(opt => {
                      const selected =
                        compositionStyling.productPlacement === opt.id
                      return (
                        <label
                          key={opt.id}
                          className={cn(
                            "focus-within:ring-ring focus-within:ring-offset-background relative inline-flex cursor-pointer items-center rounded border px-2 py-1 text-[11px] font-medium transition-colors focus-within:ring-2 focus-within:ring-offset-1",
                            selected
                              ? "border-brand-gold bg-brand-gold-subtle/70 text-foreground shadow-surface"
                              : "border-border bg-card text-muted-foreground hover:border-brand-blue/50 hover:text-foreground",
                            !showProduct && "pointer-events-none opacity-50"
                          )}
                        >
                          <input
                            type="radio"
                            name="compose-product-placement"
                            value={opt.id}
                            checked={selected}
                            disabled={!showProduct}
                            onChange={() =>
                              onStyleChange("productPlacement", opt.id)
                            }
                            className="sr-only"
                          />
                          {opt.label}
                        </label>
                      )
                    })}
                  </div>
                </fieldset>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="compose-productAlign"
                    className="text-muted-foreground text-[11px] font-medium"
                  >
                    Product Horizontal Alignment
                  </Label>
                  <select
                    id="compose-productAlign"
                    value={compositionStyling.productAlign ?? "auto"}
                    disabled={!showProduct}
                    onChange={e =>
                      onStyleChange(
                        "productAlign",
                        e.target.value === "auto"
                          ? undefined
                          : (e.target.value as ProductHorizontalAlign)
                      )
                    }
                    className={PRODUCT_SELECT_CLASS}
                  >
                    <option value="auto">Auto (Placement Default)</option>
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </div>

                <div className="ad-prop-span-2 min-w-0 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label
                      htmlFor="compose-productScale"
                      className="text-muted-foreground text-[11px] font-medium"
                    >
                      Product Size
                    </Label>
                    <span className="font-mono text-[11px] font-medium">
                      {Math.round(currentProductScale * 100)}%
                    </span>
                  </div>
                  <input
                    id="compose-productScale"
                    type="range"
                    min={0.5}
                    max={1.25}
                    step={0.05}
                    value={currentProductScale}
                    aria-valuetext={`${Math.round(currentProductScale * 100)}%`}
                    disabled={!showProduct}
                    onChange={e =>
                      onStyleChange("productScale", Number(e.target.value))
                    }
                    className={RANGE_SLIDER_CLASS}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label
                      htmlFor="compose-productOffsetX"
                      className="text-muted-foreground text-[11px] font-medium"
                    >
                      Horizontal Position
                    </Label>
                    <span className="font-mono text-[11px] font-medium">
                      {currentProductOffsetX > 0
                        ? `+${currentProductOffsetX}%`
                        : `${currentProductOffsetX}%`}
                    </span>
                  </div>
                  <input
                    id="compose-productOffsetX"
                    type="range"
                    min={-100}
                    max={100}
                    step={5}
                    value={currentProductOffsetX}
                    aria-valuetext={formatDirectionalOffsetText(
                      currentProductOffsetX,
                      "%",
                      "right",
                      "left",
                      "default"
                    )}
                    disabled={!showProduct}
                    onChange={e =>
                      onStyleChange("productOffsetX", Number(e.target.value))
                    }
                    className={RANGE_SLIDER_CLASS}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label
                      htmlFor="compose-productOffsetY"
                      className="text-muted-foreground text-[11px] font-medium"
                    >
                      Vertical Position
                    </Label>
                    <span className="font-mono text-[11px] font-medium">
                      {currentProductOffsetY > 0
                        ? `+${currentProductOffsetY}%`
                        : `${currentProductOffsetY}%`}
                    </span>
                  </div>
                  <input
                    id="compose-productOffsetY"
                    type="range"
                    min={-100}
                    max={100}
                    step={5}
                    value={currentProductOffsetY}
                    aria-valuetext={formatDirectionalOffsetText(
                      currentProductOffsetY,
                      "%",
                      "down",
                      "up",
                      "default"
                    )}
                    disabled={!showProduct}
                    onChange={e =>
                      onStyleChange("productOffsetY", Number(e.target.value))
                    }
                    className={RANGE_SLIDER_CLASS}
                  />
                </div>
              </div>

              {/* Visual Separation, Layering & Opacity */}
              <div className="ad-prop-grid-3 border-border/70 border-t pt-4">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="compose-productTreatment"
                    className="text-muted-foreground text-[11px] font-medium"
                  >
                    Background Separation
                  </Label>
                  <select
                    id="compose-productTreatment"
                    value={currentProductTreatment}
                    disabled={!showProduct}
                    onChange={e =>
                      onStyleChange(
                        "productTreatment",
                        e.target.value as ProductTreatment
                      )
                    }
                    className={PRODUCT_SELECT_CLASS}
                  >
                    <option value="none">None (Clean Cutout)</option>
                    <option value="spotlight">Ambient Spotlight</option>
                    <option value="pedestal-shadow">Pedestal Shadow</option>
                    <option value="framed-card">Studio Card</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="compose-productLayer"
                    className="text-muted-foreground text-[11px] font-medium"
                  >
                    Product Layering
                  </Label>
                  <select
                    id="compose-productLayer"
                    value={currentProductLayer}
                    disabled={!showProduct}
                    onChange={e =>
                      onStyleChange(
                        "productLayer",
                        e.target.value as ProductLayerOrder
                      )
                    }
                    className={PRODUCT_SELECT_CLASS}
                  >
                    <option value="above-scrim">Above Scrim (Crisp)</option>
                    <option value="below-scrim">Behind Scrim (Blended)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label
                      htmlFor="compose-productOpacity"
                      className="text-muted-foreground text-[11px] font-medium"
                    >
                      Product Opacity
                    </Label>
                    <span className="font-mono text-[11px] font-medium">
                      {Math.round(currentProductOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    id="compose-productOpacity"
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={currentProductOpacity}
                    aria-valuetext={`${Math.round(currentProductOpacity * 100)}%`}
                    disabled={!showProduct}
                    onChange={e =>
                      onStyleChange("productOpacity", Number(e.target.value))
                    }
                    className={RANGE_SLIDER_CLASS}
                  />
                </div>
              </div>

              {/* Shadow Styling Controls */}
              <div className="border-border/70 space-y-3 border-t pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    Product Shadow Styling
                  </span>
                  <label
                    htmlFor="compose-productShadowEnabled"
                    className="text-muted-foreground flex cursor-pointer items-center gap-1.5 text-xs"
                  >
                    <input
                      id="compose-productShadowEnabled"
                      type="checkbox"
                      checked={isProductShadowEnabled}
                      disabled={!showProduct}
                      onChange={e =>
                        onStyleChange("productShadowEnabled", e.target.checked)
                      }
                      className={CHECKBOX_CLASS}
                    />
                    Enable Drop Shadow
                  </label>
                </div>

                {isProductShadowEnabled && (
                  <div className="ad-prop-grid-2">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label
                          htmlFor="compose-shadowIntensity"
                          className="text-muted-foreground text-[11px] font-medium"
                        >
                          Shadow Intensity
                        </Label>
                        <span className="font-mono text-[11px]">
                          {Math.round(currentShadowIntensity * 100)}%
                        </span>
                      </div>
                      <input
                        id="compose-shadowIntensity"
                        type="range"
                        min={0}
                        max={0.85}
                        step={0.05}
                        value={currentShadowIntensity}
                        aria-valuetext={`${Math.round(currentShadowIntensity * 100)}%`}
                        disabled={!showProduct}
                        onChange={e =>
                          onStyleChange(
                            "productShadowIntensity",
                            Number(e.target.value)
                          )
                        }
                        className={RANGE_SLIDER_CLASS}
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label
                          htmlFor="compose-shadowBlur"
                          className="text-muted-foreground text-[11px] font-medium"
                        >
                          Shadow Blur
                        </Label>
                        <span className="font-mono text-[11px]">
                          {currentShadowBlur}px
                        </span>
                      </div>
                      <input
                        id="compose-shadowBlur"
                        type="range"
                        min={0}
                        max={64}
                        step={2}
                        value={currentShadowBlur}
                        aria-valuetext={`${currentShadowBlur} pixels`}
                        disabled={!showProduct}
                        onChange={e =>
                          onStyleChange(
                            "productShadowBlur",
                            Number(e.target.value)
                          )
                        }
                        className={RANGE_SLIDER_CLASS}
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label
                          htmlFor="compose-shadowOffsetX"
                          className="text-muted-foreground text-[11px] font-medium"
                        >
                          Shadow Offset X
                        </Label>
                        <span className="font-mono text-[11px]">
                          {currentShadowOffsetX}px
                        </span>
                      </div>
                      <input
                        id="compose-shadowOffsetX"
                        type="range"
                        min={-30}
                        max={30}
                        step={2}
                        value={currentShadowOffsetX}
                        aria-valuetext={formatDirectionalOffsetText(
                          currentShadowOffsetX,
                          "px",
                          "right",
                          "left"
                        )}
                        disabled={!showProduct}
                        onChange={e =>
                          onStyleChange(
                            "productShadowOffsetX",
                            Number(e.target.value)
                          )
                        }
                        className={RANGE_SLIDER_CLASS}
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label
                          htmlFor="compose-shadowOffsetY"
                          className="text-muted-foreground text-[11px] font-medium"
                        >
                          Shadow Offset Y
                        </Label>
                        <span className="font-mono text-[11px]">
                          {currentShadowOffsetY}px
                        </span>
                      </div>
                      <input
                        id="compose-shadowOffsetY"
                        type="range"
                        min={-10}
                        max={50}
                        step={2}
                        value={currentShadowOffsetY}
                        aria-valuetext={formatDirectionalOffsetText(
                          currentShadowOffsetY,
                          "px",
                          "down",
                          "up"
                        )}
                        disabled={!showProduct}
                        onChange={e =>
                          onStyleChange(
                            "productShadowOffsetY",
                            Number(e.target.value)
                          )
                        }
                        className={RANGE_SLIDER_CLASS}
                      />
                    </div>
                  </div>
                )}
              </div>

              {productIntegrationHint && (
                <div
                  role="status"
                  className="border-brand-blue/30 bg-brand-blue-subtle text-brand-blue-strong flex items-start gap-2 rounded-md border p-2.5 text-xs"
                >
                  <IconInfoCircle
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0"
                  />
                  <span>{productIntegrationHint}</span>
                </div>
              )}
            </>
          ) : (
            <div className="border-border bg-secondary/35 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed p-3.5 text-xs">
              <p className="text-muted-foreground text-[11px]">
                No product cutout uploaded yet. Upload a transparent PNG, WebP, or isolated product photo (min 32×32 px, max 10MB) to configure positioning and studio shadows.
              </p>
              {onProductImageSelect && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => productUploadRef.current?.click()}
                  className="h-7 gap-1 text-[11px]"
                >
                  <IconUpload aria-hidden="true" className="size-3" />
                  Upload Product Cutout
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Appearance & Readability Customization */}
      <Card className="border-border bg-card shadow-surface overflow-hidden">
        <CardHeader className="border-border/70 border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <IconPalette
              aria-hidden="true"
              className="text-brand-blue-strong size-4"
            />
            <CardTitle className="text-base font-semibold tracking-tight">
              Appearance, Colors & Readability
            </CardTitle>
          </div>
          <CardDescription className="text-xs">
            Customize text contrast, CTA accent color, scrim overlay, solid background fill, and font scale.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3.5 px-4 pb-4 pt-3.5">
          {/* Text Theme & Custom Text Color */}
          <div className="ad-prop-grid-2">
            <fieldset className="space-y-1.5">
              <legend className="text-xs font-semibold leading-none">
                Text Theme
              </legend>
              <div className="flex gap-2 pt-0.5">
                {(["light", "dark"] as const).map(theme => {
                  const selected =
                    compositionStyling.textColor === theme &&
                    !compositionStyling.customTextColor
                  return (
                    <Button
                      key={theme}
                      type="button"
                      size="sm"
                      variant={selected ? "default" : "outline"}
                      aria-pressed={selected}
                      onClick={() =>
                        onStylePatch({
                          textColor: theme,
                          customTextColor: undefined
                        })
                      }
                      className="h-8 flex-1 text-xs capitalize"
                    >
                      {theme} Text
                    </Button>
                  )
                })}
              </div>
            </fieldset>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="compose-customTextColor"
                  className="text-xs font-semibold"
                >
                  Custom Text Color
                </Label>
                {compositionStyling.customTextColor && (
                  <button
                    type="button"
                    onClick={() => onStyleChange("customTextColor", undefined)}
                    className="text-brand-blue-strong ring-offset-background focus-visible:ring-ring rounded text-[11px] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                  >
                    Use Theme Default
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="compose-customTextColor"
                  type="color"
                  value={
                    compositionStyling.customTextColor ||
                    (compositionStyling.textColor === "dark"
                      ? "#1A1A1A"
                      : "#FFFFFF")
                  }
                  onChange={e =>
                    onStyleChange("customTextColor", e.target.value)
                  }
                  className={COLOR_INPUT_CLASS}
                />
                <span className="text-muted-foreground font-mono text-xs">
                  {compositionStyling.customTextColor ||
                    (compositionStyling.textColor === "dark"
                      ? "#1A1A1A"
                      : "#FFFFFF")}
                </span>
              </div>
            </div>
          </div>

          {/* CTA / Badge Accent & Text Color */}
          <div className="ad-prop-grid-2 border-border/70 border-t pt-4">
            <div className="space-y-1.5">
              <Label
                htmlFor="compose-accentColor"
                className="text-xs font-semibold"
              >
                CTA & Badge Accent Color
              </Label>
              <div className="flex items-center gap-2">
                <input
                  id="compose-accentColor"
                  type="color"
                  value={compositionStyling.accentColor}
                  onChange={e =>
                    onStylePatch({
                      accentColor: e.target.value,
                      ctaTextColor: deriveReadableCtaTextColor(e.target.value)
                    })
                  }
                  className={COLOR_INPUT_CLASS}
                />
                <span className="text-muted-foreground font-mono text-xs">
                  {compositionStyling.accentColor}
                </span>
              </div>
              <fieldset className="pt-1">
                <legend className="sr-only">
                  CTA &amp; Badge Accent Color Swatches
                </legend>
                <div className="flex flex-wrap gap-1.5">
                  {accentSwatches.map(swatch => {
                    const isSelected =
                      compositionStyling.accentColor.toLowerCase() ===
                      swatch.toLowerCase()
                    const swatchLabel = formatSwatchTitle(swatch)
                    return (
                      <button
                        key={swatch}
                        type="button"
                        aria-label={`Select accent color ${swatchLabel}${isSelected ? ", selected" : ""}`}
                        aria-pressed={isSelected}
                        title={swatchLabel}
                        onClick={() =>
                          onStylePatch({
                            accentColor: swatch,
                            ctaTextColor: deriveReadableCtaTextColor(swatch)
                          })
                        }
                        className={cn(
                          "ring-offset-background focus-visible:ring-ring size-5 rounded-full border transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                          isSelected
                            ? "ring-brand-gold ring-2 ring-offset-1"
                            : "border-black/20"
                        )}
                        style={{ backgroundColor: swatch }}
                      />
                    )
                  })}
                </div>
              </fieldset>
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="compose-ctaTextColor"
                className="text-xs font-semibold"
              >
                CTA & Badge Text Color
              </Label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="compose-ctaTextColor"
                  type="color"
                  value={compositionStyling.ctaTextColor || "#FFFFFF"}
                  onChange={e => onStyleChange("ctaTextColor", e.target.value)}
                  className={COLOR_INPUT_CLASS}
                />
                <fieldset>
                  <legend className="sr-only">
                    CTA &amp; Badge Text Color Presets
                  </legend>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-pressed={
                        (
                          compositionStyling.ctaTextColor || "#FFFFFF"
                        ).toUpperCase() === "#FFFFFF"
                      }
                      onClick={() => onStyleChange("ctaTextColor", "#FFFFFF")}
                      className="h-8 px-2.5 text-[11px]"
                    >
                      White
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-pressed={
                        (
                          compositionStyling.ctaTextColor || "#FFFFFF"
                        ).toUpperCase() === "#111827"
                      }
                      onClick={() => onStyleChange("ctaTextColor", "#111827")}
                      className="h-8 px-2.5 text-[11px]"
                    >
                      Dark
                    </Button>
                  </div>
                </fieldset>
              </div>
            </div>
          </div>

          {/* Scrim Tint, Overlay Strength & Typography Scale */}
          <div className="ad-prop-grid-3 border-border/70 border-t pt-4">
            <div className="space-y-1.5">
              <Label
                htmlFor="compose-primaryColor"
                className="text-xs font-semibold"
              >
                Scrim / Overlay Color
              </Label>
              <div className="flex items-center gap-2">
                <input
                  id="compose-primaryColor"
                  type="color"
                  value={compositionStyling.primaryColor}
                  onChange={e => onStyleChange("primaryColor", e.target.value)}
                  className={COLOR_INPUT_CLASS}
                />
                <span className="text-muted-foreground font-mono text-xs">
                  {compositionStyling.primaryColor}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="compose-overlayOpacity"
                  className="text-xs font-semibold"
                >
                  Overlay Opacity
                </Label>
                <span className="font-mono text-[11px]">
                  {currentOverlayOpacity !== undefined
                    ? `${Math.round(currentOverlayOpacity * 100)}%`
                    : "Auto"}
                </span>
              </div>
              <input
                id="compose-overlayOpacity"
                type="range"
                min={0}
                max={0.95}
                step={0.05}
                value={currentOverlayOpacity ?? 0.78}
                aria-valuetext={
                  currentOverlayOpacity !== undefined
                    ? `${Math.round(currentOverlayOpacity * 100)}%`
                    : "Auto"
                }
                onChange={e =>
                  onStyleChange("overlayOpacity", Number(e.target.value))
                }
                className={RANGE_SLIDER_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="compose-fontScale"
                  className="text-xs font-semibold"
                >
                  Typography Scale
                </Label>
                <span className="font-mono text-[11px]">
                  {Math.round(currentFontScale * 100)}%
                </span>
              </div>
              <input
                id="compose-fontScale"
                type="range"
                min={0.8}
                max={1.2}
                step={0.05}
                value={currentFontScale}
                aria-valuetext={`${Math.round(currentFontScale * 100)}%`}
                onChange={e =>
                  onStyleChange("fontScale", Number(e.target.value))
                }
                className={RANGE_SLIDER_CLASS}
              />
            </div>
          </div>

          {/* Solid Background Color Override */}
          <div className="border-border bg-secondary/50 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
            <label
              htmlFor="compose-useSolidBackground"
              className="flex cursor-pointer items-center gap-2 text-xs font-medium"
            >
              <input
                id="compose-useSolidBackground"
                type="checkbox"
                checked={Boolean(compositionStyling.useSolidBackground)}
                onChange={e =>
                  onStyleChange("useSolidBackground", e.target.checked)
                }
                className={CHECKBOX_CLASS}
              />
              Use Solid Background Color instead of AI Scene
            </label>
            {compositionStyling.useSolidBackground && (
              <div className="flex items-center gap-2">
                <Label
                  htmlFor="compose-backgroundColor"
                  className="text-muted-foreground text-xs"
                >
                  Fill:
                </Label>
                <input
                  id="compose-backgroundColor"
                  type="color"
                  value={compositionStyling.backgroundColor || "#0F172A"}
                  onChange={e =>
                    onStyleChange("backgroundColor", e.target.value)
                  }
                  className={COLOR_INPUT_CLASS}
                />
                <span className="text-muted-foreground font-mono text-xs">
                  {compositionStyling.backgroundColor || "#0F172A"}
                </span>
              </div>
            )}
          </div>

          {contrastWarning && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900"
            >
              <IconAlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-amber-700"
              />
              <span>{contrastWarning}</span>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
