"use client"

import React, {
  FC,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react"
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
  cardNumber: number
  totalVariations: number
  hasDuplicateName: boolean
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
  onRegisterSelectButton: (
    variationId: string,
    el: HTMLButtonElement | null
  ) => void
  onSelect: (variationId: string) => void
  onRename: (variationId: string, name: string) => boolean
  onDelete: (variationId: string, cardIndex: number) => void
  onRestore: (variationId: string) => void
  onBackgroundChange?: (variationId: string, backgroundId: string | null) => void
  onExportVariation?: (variationId: string) => Promise<boolean>
}

const VariationComparisonCard: FC<VariationComparisonCardProps> = memo(
  ({
    variation,
    cardNumber,
    totalVariations,
    hasDuplicateName,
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
    onRegisterSelectButton,
    onSelect,
    onRename,
    onDelete,
    onRestore,
    onBackgroundChange,
    onExportVariation
  }) => {
    const [isRenaming, setIsRenaming] = useState(false)
    const [draftName, setDraftName] = useState(variation.name)
    const [renameError, setRenameError] = useState<string | null>(null)
    const renameButtonRef = useRef<HTMLButtonElement | null>(null)
    const renameInputRef = useRef<HTMLInputElement | null>(null)
    const shouldRestoreRenameFocusRef = useRef(false)

    useEffect(() => {
      if (isRenaming) {
        renameInputRef.current?.focus()
      } else if (shouldRestoreRenameFocusRef.current) {
        shouldRestoreRenameFocusRef.current = false
        renameButtonRef.current?.focus()
      }
    }, [isRenaming])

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
      setRenameError(null)
      setIsRenaming(true)
    }

    const cancelRename = () => {
      setRenameError(null)
      shouldRestoreRenameFocusRef.current = true
      setIsRenaming(false)
    }

    const commitRename = (e: React.FormEvent) => {
      e.preventDefault()
      if (!draftName.trim()) {
        setRenameError("Variation name cannot be empty.")
        return
      }
      const ok = onRename(variation.id, draftName)
      if (ok) {
        setRenameError(null)
        shouldRestoreRenameFocusRef.current = true
        setIsRenaming(false)
      } else {
        setRenameError("Could not update variation name.")
      }
    }

    const presetLabel = VARIATION_PRESET_LABELS[variation.preset]
    const presetHint = VARIATION_PRESET_DESCRIPTIONS[variation.preset]
    const disambiguatedTarget = hasDuplicateName
      ? `${variation.name} (variation ${cardNumber})`
      : variation.name
    const cardRegionLabel = `Variation ${cardNumber} of ${totalVariations}: ${variation.name}`
    const selectionLabel = `Select variation ${cardNumber} of ${totalVariations}: ${variation.name} (${presetLabel})${isActive ? ", active" : ""}`
    const renameErrorId = `rename-error-${variation.id}`

    return (
      <article
        aria-label={cardRegionLabel}
        data-testid={`variation-card-${variation.id}`}
        data-active={isActive ? "true" : "false"}
        className={cn(
          "flex min-w-0 flex-col justify-between rounded-xl border p-3 transition-colors",
          isActive
            ? "border-brand-gold bg-brand-gold-subtle/25 ring-brand-gold/30 shadow-surface ring-2"
            : "border-border bg-card hover:border-brand-blue/50 hover:shadow-surface"
        )}
      >
        {/* Top Metadata Row */}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant={isActive ? "blue" : "secondary"}
              className="text-[10px] font-medium"
            >
              {presetLabel}
            </Badge>
            {isActive && (
              <Badge
                variant="gold"
                className="text-[10px] font-medium"
              >
                <IconCheck aria-hidden="true" className="mr-0.5 size-2.5" />
                Active
              </Badge>
            )}
          </div>
          {variation.lastExportResult && (
            <Badge
              variant="outline"
              className="border-emerald-300 bg-emerald-50 text-[10px] font-medium text-emerald-800"
            >
              Exported {variation.lastExportResult.format.toUpperCase()}
            </Badge>
          )}
        </div>

        {/* Separated Preview + Semantic Selection Button (overlay covers preview container safely without nested controls) */}
        <div className="relative">
          <AdCanvasPreview
            compositionInput={compositionResult.input}
            compositionInputError={compositionResult.error}
            compact
            showMetaFooter={false}
            debounceMs={30}
            canvasTestId={`ad-variation-canvas-preview-${variation.id}`}
          />

          <button
            ref={el => onRegisterSelectButton(variation.id, el)}
            type="button"
            onClick={() => onSelect(variation.id)}
            aria-pressed={isActive}
            aria-label={selectionLabel}
            data-testid={`select-variation-${variation.id}`}
            className="ring-offset-background focus-visible:ring-ring group -mx-0.5 mt-2 block w-full rounded-lg p-0.5 text-left after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
          >
            <span className="group-hover:text-brand-blue-strong text-foreground block truncate text-xs font-semibold">
              {variation.name}
            </span>
            <span className="text-muted-foreground block truncate text-[11px]">
              {variation.headline || "Untitled headline"}
            </span>
            <span
              className="text-muted-foreground block truncate text-[10px]"
              title={presetHint}
            >
              CTA: {variation.callToAction || config.callToAction} · Text:{" "}
              {variation.styling.textPlacement}
            </span>
          </button>
        </div>

        {/* Inline Rename Form */}
        {isRenaming && (
          <form
            onSubmit={commitRename}
            className="mt-2 space-y-1 border-t pt-2"
          >
            <div className="flex items-center gap-1.5">
              <Input
                ref={renameInputRef}
                value={draftName}
                onChange={e => {
                  setDraftName(e.target.value)
                  if (renameError) setRenameError(null)
                }}
                onKeyDown={e => {
                  if (e.key === "Escape") {
                    e.preventDefault()
                    cancelRename()
                  }
                }}
                aria-label={`Rename ${disambiguatedTarget}`}
                aria-invalid={Boolean(renameError)}
                aria-describedby={renameError ? renameErrorId : undefined}
                maxLength={60}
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
                onClick={cancelRename}
                aria-label={`Cancel renaming ${disambiguatedTarget}`}
                className="h-7 px-1.5"
              >
                <IconX aria-hidden="true" className="size-3.5" />
              </Button>
            </div>
            {renameError && (
              <p
                id={renameErrorId}
                role="status"
                aria-live="polite"
                className="text-destructive text-[11px]"
              >
                {renameError}
              </p>
            )}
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
              aria-label={`Background for ${disambiguatedTarget}`}
              value={cardBackground?.id || ""}
              onChange={e =>
                onBackgroundChange(variation.id, e.target.value || null)
              }
              className="border-input bg-card text-foreground shadow-surface ring-offset-background focus-visible:ring-ring flex h-7 w-full rounded-md border px-2 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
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
                ref={renameButtonRef}
                type="button"
                variant="ghost"
                size="sm"
                onClick={beginRename}
                aria-label={`Rename ${disambiguatedTarget}`}
                className="h-7 gap-1 px-2 text-[11px]"
              >
                <IconEdit aria-hidden="true" className="size-3" />
                Rename
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onRestore(variation.id)}
              aria-label={`Restore ${disambiguatedTarget}`}
              title="Restore this variation's initial snapshot"
              className="h-7 gap-1 px-2 text-[11px]"
            >
              <IconRestore aria-hidden="true" className="size-3" />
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
                aria-label={`Export ${disambiguatedTarget}`}
                className="h-7 gap-1 px-2 text-[11px]"
              >
                <IconDownload aria-hidden="true" className="size-3" />
                Export
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!canDelete}
              onClick={() => onDelete(variation.id, cardNumber - 1)}
              aria-label={`Delete ${disambiguatedTarget}`}
              title={
                canDelete
                  ? "Delete variation"
                  : "At least one variation must remain"
              }
              className="text-destructive hover:text-destructive hover:bg-destructive/10 h-7 px-2 text-[11px] disabled:opacity-40"
            >
              <IconTrash aria-hidden="true" className="size-3.5" />
            </Button>
          </div>
        </div>
      </article>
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
  const [statusAnnouncement, setStatusAnnouncement] = useState<string>("")
  const selectButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const pendingFocusVariationIdRef = useRef<string | null>(null)
  const variationsRef = useRef(variations)
  variationsRef.current = variations

  useEffect(() => {
    const targetId = pendingFocusVariationIdRef.current
    if (!targetId) return
    pendingFocusVariationIdRef.current = null
    selectButtonRefs.current.get(targetId)?.focus()
  }, [variations])

  const registerSelectButton = useCallback(
    (variationId: string, el: HTMLButtonElement | null) => {
      if (el) {
        selectButtonRefs.current.set(variationId, el)
      } else {
        selectButtonRefs.current.delete(variationId)
      }
    },
    []
  )

  const handleRenameWithAnnouncement = useCallback(
    (variationId: string, name: string): boolean => {
      const ok = onRenameVariation(variationId, name)
      if (ok) {
        setStatusAnnouncement(`Variation renamed to ${name.trim()}.`)
      }
      return ok
    },
    [onRenameVariation]
  )

  const handleDeleteWithFocus = useCallback(
    (variationId: string, cardIndex: number) => {
      const remaining = variationsRef.current.filter(v => v.id !== variationId)
      const nextTarget =
        remaining[Math.min(cardIndex, Math.max(0, remaining.length - 1))]
      pendingFocusVariationIdRef.current = nextTarget?.id ?? null
      const deleted = onDeleteVariation(variationId)
      if (!deleted) {
        pendingFocusVariationIdRef.current = null
        return
      }
      setStatusAnnouncement(
        `Variation deleted. ${remaining.length} variation${remaining.length === 1 ? "" : "s"} remaining.`
      )
    },
    [onDeleteVariation]
  )

  const handleRestoreWithAnnouncement = useCallback(
    (variationId: string) => {
      onRestoreVariation(variationId)
      setStatusAnnouncement("Variation restored to initial snapshot.")
    },
    [onRestoreVariation]
  )

  const handleGeneratePresetsWithAnnouncement = useCallback(() => {
    onGeneratePresetVariations()
    setStatusAnnouncement("Generated 4 preset variations.")
  }, [onGeneratePresetVariations])

  const handleAddVariationWithAnnouncement = useCallback(() => {
    const createdId = onAddVariation(addMode)
    if (createdId) {
      const nextCount = Math.min(
        MAX_AD_VARIATIONS,
        variationsRef.current.length + 1
      )
      setStatusAnnouncement(
        `Added variation (${nextCount} of ${MAX_AD_VARIATIONS}).`
      )
    }
  }, [addMode, onAddVariation])

  const nameCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const v of variations) {
      const normalized = v.name.trim().toLowerCase()
      counts.set(normalized, (counts.get(normalized) ?? 0) + 1)
    }
    return counts
  }, [variations])

  const activeVariation = useMemo(
    () => variations.find(v => v.id === activeVariationId) ?? variations[0],
    [activeVariationId, variations]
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
    <Card
      data-testid="ad-variation-manager"
      className="border-border bg-card shadow-surface overflow-hidden"
    >
      <CardHeader className="border-border/70 border-b pb-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <IconLayoutGrid
              aria-hidden="true"
              className="text-brand-blue-strong size-4 shrink-0"
            />
            <CardTitle className="text-base font-semibold tracking-tight">
              Ad Variations & Comparison
            </CardTitle>
            <Badge variant="outline" className="font-mono text-[11px]">
              {variations.length} / {MAX_AD_VARIATIONS}
            </Badge>
            {activeVariation && (
              <Badge
                variant="gold"
                data-testid="variation-manager-active-badge"
                className="max-w-[200px] truncate text-[11px] font-medium"
                title={activeVariation.name}
              >
                Active: {activeVariation.name}
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleGeneratePresetsWithAnnouncement}
              className="h-auto min-h-8 gap-1.5 whitespace-normal py-1 text-center text-xs"
            >
              <IconSparkles aria-hidden="true" className="size-3.5 shrink-0" />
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
                    <IconLoader2 aria-hidden="true" className="size-3.5 animate-spin" />
                    Exporting All...
                  </>
                ) : (
                  <>
                    <IconDownload aria-hidden="true" className="size-3.5" />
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

      <CardContent className="space-y-4 pt-4">
        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-testid="variation-manager-live-status"
          className="sr-only"
        >
          {statusAnnouncement}
        </p>

        {/* Toolbar: Add / Duplicate + Optional Explicit AI Copy Rewrite */}
        <div className="border-border bg-secondary/50 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <select
              aria-label="New variation preset mode"
              value={addMode}
              disabled={isAtVariationLimit}
              onChange={e =>
                setAddMode(e.target.value as AdVariationPresetKey | "duplicate")
              }
              className="border-input bg-card text-foreground shadow-surface ring-offset-background focus-visible:ring-ring flex h-8 max-w-full rounded-md border px-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50"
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
              onClick={handleAddVariationWithAnnouncement}
              className="h-8 gap-1 text-xs"
            >
              {addMode === "duplicate" ? (
                <IconCopy aria-hidden="true" className="size-3.5" />
              ) : (
                <IconPlus aria-hidden="true" className="size-3.5" />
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
              className="h-auto min-h-8 gap-1.5 whitespace-normal py-1 text-center text-xs"
            >
              {isGeneratingCopy ? (
                <>
                  <IconLoader2 aria-hidden="true" className="size-3.5 shrink-0 animate-spin" />
                  Rewriting Active Copy...
                </>
              ) : (
                <>
                  <IconSparkles aria-hidden="true" className="size-3.5 shrink-0" />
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
            <IconAlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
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
                ? "border-amber-300 bg-amber-50 text-amber-900"
                : "border-emerald-300 bg-emerald-50 text-emerald-900"
            )}
          >
            <div className="flex items-center gap-2">
              <IconCheck aria-hidden="true" className="size-4 shrink-0" />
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
          role="region"
          aria-label="Ad variations comparison list"
          data-testid="variation-comparison-grid"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2"
        >
          {variations.map((variation, idx) => {
            const hasDuplicateName =
              (nameCounts.get(variation.name.trim().toLowerCase()) ?? 0) > 1
            return (
              <VariationComparisonCard
                key={variation.id}
                variation={variation}
                cardNumber={idx + 1}
                totalVariations={variations.length}
                hasDuplicateName={hasDuplicateName}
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
                onRegisterSelectButton={registerSelectButton}
                onSelect={onSelectVariation}
                onRename={handleRenameWithAnnouncement}
                onDelete={handleDeleteWithFocus}
                onRestore={handleRestoreWithAnnouncement}
                onBackgroundChange={onVariationBackgroundChange}
                onExportVariation={onExportVariation}
              />
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
