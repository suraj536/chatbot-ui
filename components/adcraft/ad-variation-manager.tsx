"use client"

import React, { FC, memo, useMemo, useState } from "react"
import {
  AD_VARIATION_PRESET_KEYS,
  AdVariation,
  AdVariationPresetKey,
  CopyProvider,
  MAX_AD_VARIATIONS
} from "@/types/adcraft"
import {
  AdExportFormat,
  AdStudioAsset,
  AdStudioConfig,
  BatchExportSummary,
  GeneratedBackgroundItem
} from "@/lib/adcraft/use-ad-studio"
import {
  buildVariationCompositionInput,
  hasAnyExportableVariation,
  resolveVariationBackground,
  VARIATION_PRESET_DESCRIPTIONS,
  VARIATION_PRESET_LABELS
} from "@/lib/adcraft/composition-helpers"
import { AdCanvasPreview } from "./ad-canvas-preview"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card"
import {
  IconAlertCircle,
  IconCheck,
  IconCopy,
  IconDownload,
  IconEdit,
  IconLayoutGrid,
  IconLoader2,
  IconPlus,
  IconRestore,
  IconSparkles,
  IconTrash,
  IconX
} from "@tabler/icons-react"
import { cn } from "@/lib/utils"

export interface AdVariationManagerProps {
  variations: AdVariation[]
  activeVariationId: string
  config: AdStudioConfig
  productImage: AdStudioAsset
  logoImage: AdStudioAsset
  generatedBackgrounds: GeneratedBackgroundItem[]
  selectedBackground: GeneratedBackgroundItem | null
  exportFormat: AdExportFormat
  exportQuality: number
  isExporting: boolean
  lastBatchExportSummary?: BatchExportSummary | null
  copyProvider?: CopyProvider
  copyModel?: string
  isGeneratingCopy?: boolean
  copyGenerationError?: string | null
  onSelectVariation: (variationId: string) => void
  onGeneratePresetVariations: () => void
  onAddVariation: (mode?: AdVariationPresetKey | "duplicate") => string | null
  onRenameVariation: (variationId: string, name: string) => boolean
  onDeleteVariation: (variationId: string) => boolean
  onRestoreVariation: (variationId: string) => void
  onVariationBackgroundChange?: (
    variationId: string,
    backgroundId: string | null
  ) => void
  onRegenerateVariationCopyAI?: () => Promise<boolean>
  onExportVariation?: (variationId: string) => Promise<boolean>
  onExportAllVariations?: () => Promise<boolean>
}

interface VariationComparisonCardProps {
  variation: AdVariation
  isActive: boolean
  canDelete: boolean
  config: AdStudioConfig
  productImage: AdStudioAsset
  logoImage: AdStudioAsset
  generatedBackgrounds: GeneratedBackgroundItem[]
  selectedBackground: GeneratedBackgroundItem | null
  exportFormat: AdExportFormat
  exportQuality: number
  isExporting: boolean
  isGeneratingCopy: boolean
  onSelect: (variationId: string) => void
  onRename: (variationId: string, name: string) => boolean
  onDelete: (variationId: string) => boolean
  onRestore: (variationId: string) => void
  onBackgroundChange?: (variationId: string, backgroundId: string | null) => void
  onExportVariation?: (variationId: string) => Promise<boolean>
}

const VariationComparisonCard: FC<VariationComparisonCardProps> = memo(
  ({
    variation,
    isActive,
    canDelete,
    config,
    productImage,
    logoImage,
    generatedBackgrounds,
    selectedBackground,
    exportFormat,
    exportQuality,
    isExporting,
    isGeneratingCopy,
    onSelect,
    onRename,
    onDelete,
    onRestore,
    onBackgroundChange,
    onExportVariation
  }) => {
    const [isRenaming, setIsRenaming] = useState(false)
    const [draftName, setDraftName] = useState(variation.name)

    const cardBackground = useMemo(
      () =>
        resolveVariationBackground(
          variation,
          generatedBackgrounds,
          selectedBackground
        ),
      [generatedBackgrounds, selectedBackground, variation]
    )

    const compositionResult = useMemo(
      () =>
        buildVariationCompositionInput({
          variation,
          config,
          productImage,
          logoImage,
          generatedBackgrounds,
          selectedBackground,
          outputFormat: exportFormat,
          quality: exportQuality
        }),
      [
        config,
        exportFormat,
        exportQuality,
        generatedBackgrounds,
        logoImage,
        productImage,
        selectedBackground,
        variation
      ]
    )

    const beginRename = () => {
      setDraftName(variation.name)
      setIsRenaming(true)
    }

    const commitRename = (e: React.FormEvent) => {
      e.preventDefault()
      const ok = onRename(variation.id, draftName)
      if (ok) {
        setIsRenaming(false)
      }
    }

    const presetLabel = VARIATION_PRESET_LABELS[variation.preset]
    const presetHint = VARIATION_PRESET_DESCRIPTIONS[variation.preset]

    return (
      <div
        data-testid={`variation-card-${variation.id}`}
        data-active={isActive ? "true" : "false"}
        className={cn(
          "bg-card flex flex-col justify-between rounded-xl border p-3 transition-all",
          isActive
            ? "border-primary ring-primary/25 shadow-sm ring-2"
            : "border-border hover:border-primary/40"
        )}
      >
        {/* Top Metadata Row */}
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant={isActive ? "default" : "secondary"}
              className="text-[10px]"
            >
              {presetLabel}
            </Badge>
            {isActive && (
              <Badge
                variant="outline"
                className="border-primary/40 text-primary text-[10px]"
              >
                <IconCheck className="mr-0.5 size-2.5" />
                Active
              </Badge>
            )}
          </div>
          {variation.lastExportResult && (
            <Badge
              variant="outline"
              className="border-green-500/40 bg-green-500/10 text-[10px] text-green-700 dark:text-green-300"
            >
              Exported {variation.lastExportResult.format.toUpperCase()}
            </Badge>
          )}
        </div>

        {/* Clickable Live Canvas Selection Area (no nested interactive buttons) */}
        <button
          type="button"
          onClick={() => onSelect(variation.id)}
          aria-pressed={isActive}
          data-testid={`select-variation-${variation.id}`}
          className="focus-visible:ring-ring group block w-full rounded-lg text-left focus-visible:outline-none focus-visible:ring-2"
        >
          <AdCanvasPreview
            compositionInput={compositionResult.input}
            compositionInputError={compositionResult.error}
            compact
            showMetaFooter={false}
            debounceMs={30}
            canvasTestId={`ad-variation-canvas-preview-${variation.id}`}
          />

          <div className="mt-2 space-y-0.5 px-0.5">
            <p className="group-hover:text-primary truncate text-xs font-semibold">
              {variation.name}
            </p>
            <p className="text-muted-foreground truncate text-[11px]">
              {variation.headline || "Untitled headline"}
            </p>
            <p
              className="text-muted-foreground/80 truncate text-[10px]"
              title={presetHint}
            >
              CTA: {variation.callToAction || config.callToAction} · Text:{" "}
              {variation.styling.textPlacement}
            </p>
          </div>
        </button>

        {/* Inline Rename Form */}
        {isRenaming && (
          <form
            onSubmit={commitRename}
            className="mt-2 flex items-center gap-1.5 border-t pt-2"
          >
            <Input
              value={draftName}
              onChange={e => setDraftName(e.target.value)}
              aria-label={`Rename ${variation.name}`}
              maxLength={60}
              autoFocus
              className="h-7 text-xs"
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={!draftName.trim()}
              className="h-7 px-2 text-[11px]"
            >
              Save
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setIsRenaming(false)}
              aria-label="Cancel rename"
              className="h-7 px-1.5"
            >
              <IconX className="size-3.5" />
            </Button>
          </form>
        )}

        {/* Per-Variation Background Switcher (when Step 3 generated multiple backgrounds) */}
        {generatedBackgrounds.length > 1 && onBackgroundChange && (
          <div className="mt-2 border-t pt-2">
            <label
              htmlFor={`variation-bg-${variation.id}`}
              className="text-muted-foreground mb-1 block text-[10px] font-medium"
            >
              Variation Background
            </label>
            <select
              id={`variation-bg-${variation.id}`}
              aria-label={`Background for ${variation.name}`}
              value={cardBackground?.id || ""}
              onChange={e =>
                onBackgroundChange(variation.id, e.target.value || null)
              }
              className="border-input bg-background flex h-7 w-full rounded-md border px-2 text-[11px]"
            >
              {generatedBackgrounds.map((bg, idx) => (
                <option key={bg.id} value={bg.id}>
                  Background #{idx + 1} ({bg.providerUsed})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Card Action Footer */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 border-t pt-2">
          <div className="flex flex-wrap items-center gap-1">
            {!isRenaming && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={beginRename}
                aria-label={`Rename ${variation.name}`}
                className="h-7 gap-1 px-2 text-[11px]"
              >
                <IconEdit className="size-3" />
                Rename
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onRestore(variation.id)}
              aria-label={`Restore ${variation.name}`}
              title="Restore this variation's initial snapshot"
              className="h-7 gap-1 px-2 text-[11px]"
            >
              <IconRestore className="size-3" />
              Restore
            </Button>
          </div>

          <div className="flex items-center gap-1">
            {onExportVariation && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={
                  isExporting ||
                  isGeneratingCopy ||
                  Boolean(compositionResult.error)
                }
                onClick={() => onExportVariation(variation.id)}
                aria-label={`Export ${variation.name}`}
                className="h-7 gap-1 px-2 text-[11px]"
              >
                <IconDownload className="size-3" />
                Export
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!canDelete}
              onClick={() => onDelete(variation.id)}
              aria-label={`Delete ${variation.name}`}
              title={
                canDelete
                  ? "Delete variation"
                  : "At least one variation must remain"
              }
              className="text-destructive hover:text-destructive hover:bg-destructive/10 h-7 px-2 text-[11px] disabled:opacity-40"
            >
              <IconTrash className="size-3.5" />
            </Button>
          </div>
        </div>
      </div>
    )
  }
)

VariationComparisonCard.displayName = "VariationComparisonCard"

function formatProviderName(provider?: CopyProvider): string {
  if (provider === "cloudflare") return "Cloudflare Workers AI"
  if (provider === "gemini") return "Google Gemini"
  return "Template Draft"
}

export const AdVariationManager: FC<AdVariationManagerProps> = ({
  variations,
  activeVariationId,
  config,
  productImage,
  logoImage,
  generatedBackgrounds,
  selectedBackground,
  exportFormat,
  exportQuality,
  isExporting,
  lastBatchExportSummary,
  copyProvider,
  copyModel,
  isGeneratingCopy = false,
  copyGenerationError,
  onSelectVariation,
  onGeneratePresetVariations,
  onAddVariation,
  onRenameVariation,
  onDeleteVariation,
  onRestoreVariation,
  onVariationBackgroundChange,
  onRegenerateVariationCopyAI,
  onExportVariation,
  onExportAllVariations
}) => {
  const [addMode, setAddMode] = useState<AdVariationPresetKey | "duplicate">(
    "duplicate"
  )

  const isAtVariationLimit = variations.length >= MAX_AD_VARIATIONS
  const canDelete = variations.length > 1
  const aiRewriteBlockedByTemplate = copyProvider === "template"
  const hasExportableVariation = useMemo(
    () =>
      hasAnyExportableVariation({
        variations,
        config,
        productImage,
        logoImage,
        generatedBackgrounds,
        selectedBackground,
        outputFormat: exportFormat,
        quality: exportQuality
      }),
    [
      config,
      exportFormat,
      exportQuality,
      generatedBackgrounds,
      logoImage,
      productImage,
      selectedBackground,
      variations
    ]
  )

  return (
    <Card data-testid="ad-variation-manager">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <IconLayoutGrid className="text-primary size-4" />
            <CardTitle className="text-base font-semibold">
              Ad Variations & Comparison
            </CardTitle>
            <Badge variant="outline" className="font-mono text-[11px]">
              {variations.length} / {MAX_AD_VARIATIONS}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onGeneratePresetVariations}
              className="h-8 gap-1.5 text-xs"
            >
              <IconSparkles className="size-3.5" />
              Generate 4 Preset Variations
            </Button>

            {variations.length > 1 && onExportAllVariations && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={
                  isExporting || isGeneratingCopy || !hasExportableVariation
                }
                onClick={onExportAllVariations}
                className="h-8 gap-1.5 text-xs"
              >
                {isExporting ? (
                  <>
                    <IconLoader2 className="size-3.5 animate-spin" />
                    Exporting All...
                  </>
                ) : (
                  <>
                    <IconDownload className="size-3.5" />
                    Export All ({variations.length})
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
        <CardDescription className="text-xs">
          Compare live HTML5 Canvas variations side by side using your existing copy alternatives, palette, and session backgrounds — no extra AI API calls unless you explicitly trigger an AI rewrite. Variations are kept in your current Studio session across steps.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Toolbar: Add / Duplicate + Optional Explicit AI Copy Rewrite */}
        <div className="bg-muted/30 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="New variation preset mode"
              value={addMode}
              disabled={isAtVariationLimit}
              onChange={e =>
                setAddMode(e.target.value as AdVariationPresetKey | "duplicate")
              }
              className="border-input bg-background flex h-8 rounded-md border px-2.5 text-xs disabled:opacity-50"
            >
              <option value="duplicate">Duplicate Active Variation</option>
              {AD_VARIATION_PRESET_KEYS.map(key => (
                <option key={key} value={key}>
                  Preset: {VARIATION_PRESET_LABELS[key]}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isAtVariationLimit}
              onClick={() => onAddVariation(addMode)}
              className="h-8 gap-1 text-xs"
            >
              {addMode === "duplicate" ? (
                <IconCopy className="size-3.5" />
              ) : (
                <IconPlus className="size-3.5" />
              )}
              {isAtVariationLimit
                ? `Limit Reached (${MAX_AD_VARIATIONS})`
                : "Add Variation"}
            </Button>
          </div>

          {onRegenerateVariationCopyAI && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isGeneratingCopy || aiRewriteBlockedByTemplate}
              onClick={onRegenerateVariationCopyAI}
              title={
                aiRewriteBlockedByTemplate
                  ? "Select Cloudflare Workers AI or Google Gemini in Step 2 to run AI rewrites"
                  : `Rewrite active variation copy via ${formatProviderName(copyProvider)}${copyModel ? ` (${copyModel})` : ""}`
              }
              className="h-8 gap-1.5 text-xs"
            >
              {isGeneratingCopy ? (
                <>
                  <IconLoader2 className="size-3.5 animate-spin" />
                  Rewriting Active Copy...
                </>
              ) : (
                <>
                  <IconSparkles className="size-3.5" />
                  AI Rewrite Active Copy ({formatProviderName(copyProvider)})
                </>
              )}
            </Button>
          )}
        </div>

        {/* Optional Step-4 AI Rewrite Error Banner */}
        {copyGenerationError && (
          <div
            role="alert"
            className="border-destructive/40 bg-destructive/10 text-destructive flex items-start gap-2 rounded-lg border p-2.5 text-xs"
          >
            <IconAlertCircle className="mt-0.5 size-4 shrink-0" />
            <div>
              <p className="font-semibold">AI Copy Rewrite Notice</p>
              <p className="text-muted-foreground mt-0.5">
                {copyGenerationError}
              </p>
            </div>
          </div>
        )}

        {/* Batch Export Status Banner */}
        {lastBatchExportSummary && (
          <div
            role="status"
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 text-xs",
              lastBatchExportSummary.failedCount > 0
                ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                : "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300"
            )}
          >
            <div className="flex items-center gap-2">
              <IconCheck className="size-4 shrink-0" />
              <span>
                Batch Export: exported{" "}
                <strong>{lastBatchExportSummary.exportedCount}</strong> of{" "}
                <strong>{lastBatchExportSummary.results.length}</strong>{" "}
                variations
                {lastBatchExportSummary.failedCount > 0 &&
                  ` (${lastBatchExportSummary.failedCount} failed)`}
                .
              </span>
            </div>
          </div>
        )}

        {/* Responsive Real-Canvas Comparison Grid */}
        <div
          data-testid="variation-comparison-grid"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          {variations.map(variation => (
            <VariationComparisonCard
              key={variation.id}
              variation={variation}
              isActive={variation.id === activeVariationId}
              canDelete={canDelete}
              config={config}
              productImage={productImage}
              logoImage={logoImage}
              generatedBackgrounds={generatedBackgrounds}
              selectedBackground={selectedBackground}
              exportFormat={exportFormat}
              exportQuality={exportQuality}
              isExporting={isExporting}
              isGeneratingCopy={isGeneratingCopy}
              onSelect={onSelectVariation}
              onRename={onRenameVariation}
              onDelete={onDeleteVariation}
              onRestore={onRestoreVariation}
              onBackgroundChange={onVariationBackgroundChange}
              onExportVariation={onExportVariation}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
