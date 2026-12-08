"use client"

import React, { FC, useEffect, useRef, useState } from "react"
import {
  AD_FORMAT_CLOUDFLARE_FLUX_MAP,
  AD_FORMATS,
  AD_FORMAT_STABILITY_MAP,
  SUPPORTED_CLOUDFLARE_MODELS,
  SupportedVisualModel,
  VISUAL_MODEL_CAPABILITIES,
  VisualProvider,
  getDefaultModelForProvider,
  getVisualProviderForModel
} from "@/types/adcraft"
import {
  AdStudioConfig,
  GeneratedBackgroundItem,
  MAX_BACKGROUND_PROMPT_LENGTH
} from "@/lib/adcraft/use-ad-studio"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card"
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconCopy,
  IconInfoCircle,
  IconLoader2,
  IconPhoto,
  IconRefresh,
  IconSparkles,
  IconWand
} from "@tabler/icons-react"
import { cn } from "@/lib/utils"

const VISUAL_PROVIDER_OPTIONS: Array<{
  id: VisualProvider
  name: string
  description: string
}> = [
  {
    id: "stability",
    name: "Stability AI",
    description: "High-detail diffusion with negative prompt & seed controls"
  },
  {
    id: "cloudflare",
    name: "Cloudflare Workers AI",
    description: "Serverless FLUX.2 Klein 9B commercial backdrop rendering"
  }
]

const STABILITY_MODEL_OPTIONS = (
  ["stability-image-ultra", "stability-image-core"] as const
).map(id => VISUAL_MODEL_CAPABILITIES[id])

const CLOUDFLARE_MODEL_OPTIONS = SUPPORTED_CLOUDFLARE_MODELS.map(
  id => VISUAL_MODEL_CAPABILITIES[id]
)

function getAspectClass(format: AdStudioConfig["format"]): string {
  switch (format) {
    case "portrait":
      return "aspect-[4/5] max-w-[340px]"
    case "story":
      return "aspect-[9/16] max-w-[260px]"
    case "landscape":
      return "aspect-[1.91/1] max-w-[460px]"
    case "square":
    default:
      return "aspect-square max-w-[380px]"
  }
}

function getProviderDisplayName(provider: VisualProvider): string {
  return provider === "cloudflare" ? "Cloudflare Workers AI" : "Stability AI"
}

function getModelDisplayName(model: SupportedVisualModel): string {
  return VISUAL_MODEL_CAPABILITIES[model]?.shortName || "Stability Ultra"
}

interface Step3ValidationTarget {
  key: "backgroundPrompt" | "negativePrompt" | "visualSeed"
  elementId: string
  inAdvancedPanel: boolean
}

const STEP3_DOM_FIELD_ORDER: readonly Step3ValidationTarget[] = [
  {
    key: "backgroundPrompt",
    elementId: "visual-bg-prompt",
    inAdvancedPanel: false
  },
  {
    key: "negativePrompt",
    elementId: "visual-negative-prompt",
    inAdvancedPanel: true
  },
  {
    key: "visualSeed",
    elementId: "visual-seed-input",
    inAdvancedPanel: true
  }
]

function isStep3FocusableElement(
  el: HTMLElement | null
): el is HTMLElement {
  if (!el || el.hidden || el.getAttribute("aria-hidden") === "true") {
    return false
  }
  const maybeDisableable = el as HTMLInputElement
  return !maybeDisableable.disabled
}

export interface AdStudioVisualStepProps {
  workspaceId: string
  config: AdStudioConfig
  backgroundPrompt: string
  visualProvider?: VisualProvider
  visualModel: SupportedVisualModel
  negativePrompt: string
  visualSeed: string
  generatedBackgrounds: GeneratedBackgroundItem[]
  selectedBackground: GeneratedBackgroundItem | null
  isGeneratingVisual: boolean
  visualGenerationError: string | null
  visualFieldErrors: Record<string, string>
  validationAttemptCount?: number
  recoveryFieldKey?: string | null
  onValidationFocusFallback?: () => void
  onValidationFocusResolved?: () => void
  isVisualPromptStale: boolean
  isVisualFormatStale: boolean
  isVisualStale: boolean
  staleVisualAcknowledged: boolean
  onBackgroundPromptChange: (value: string) => void
  onVisualProviderChange?: (provider: VisualProvider) => void
  onVisualModelChange: (model: SupportedVisualModel) => void
  onNegativePromptChange: (value: string) => void
  onVisualSeedChange: (value: string) => void
  onGenerateVisual: () => Promise<boolean>
  onSelectBackground: (id: string) => void
  onRevertPromptToSelected: () => void
  onAcknowledgeStaleVisual: (acknowledged: boolean) => void
  onPrevStep: () => void
  onNextStep: () => void
}

export const AdStudioVisualStep: FC<AdStudioVisualStepProps> = ({
  config,
  backgroundPrompt,
  visualProvider,
  visualModel,
  negativePrompt,
  visualSeed,
  generatedBackgrounds,
  selectedBackground,
  isGeneratingVisual,
  visualGenerationError,
  visualFieldErrors,
  validationAttemptCount = 0,
  recoveryFieldKey,
  onValidationFocusFallback,
  onValidationFocusResolved,
  isVisualPromptStale,
  isVisualFormatStale,
  isVisualStale,
  staleVisualAcknowledged,
  onBackgroundPromptChange,
  onVisualProviderChange,
  onVisualModelChange,
  onNegativePromptChange,
  onVisualSeedChange,
  onGenerateVisual,
  onSelectBackground,
  onRevertPromptToSelected,
  onAcknowledgeStaleVisual,
  onPrevStep,
  onNextStep
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const isMountedRef = useRef(true)
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const errorBannerRef = useRef<HTMLDivElement | null>(null)
  const lastHandledAttemptRef = useRef<number>(0)
  const pendingFocusTargetRef = useRef<Step3ValidationTarget | null>(null)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      if (copyTimeoutRef.current !== null) {
        clearTimeout(copyTimeoutRef.current)
        copyTimeoutRef.current = null
      }
    }
  }, [])

  const activeProvider: VisualProvider =
    visualProvider ?? getVisualProviderForModel(visualModel)
  const activeCapability =
    VISUAL_MODEL_CAPABILITIES[visualModel] ??
    VISUAL_MODEL_CAPABILITIES[getDefaultModelForProvider(activeProvider)]
  const providerDisplayName = getProviderDisplayName(activeProvider)
  const currentFormat = AD_FORMATS[config.format]
  const stabilityAspectRatio = AD_FORMAT_STABILITY_MAP[config.format]
  const cloudflareDimensions = AD_FORMAT_CLOUDFLARE_FLUX_MAP[config.format]
  const visibleModels =
    activeProvider === "cloudflare"
      ? CLOUDFLARE_MODEL_OPTIONS
      : STABILITY_MODEL_OPTIONS
  const supportsAdvancedControls =
    activeCapability.supportsNegativePrompt || activeCapability.supportsSeed

  const handleCopyPrompt = async () => {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      return
    }
    try {
      await navigator.clipboard.writeText(backgroundPrompt)
      if (!isMountedRef.current) return
      setCopiedPrompt(true)
      if (copyTimeoutRef.current !== null) {
        clearTimeout(copyTimeoutRef.current)
      }
      copyTimeoutRef.current = setTimeout(() => {
        copyTimeoutRef.current = null
        if (isMountedRef.current) {
          setCopiedPrompt(false)
        }
      }, 2000)
    } catch {
      // Clipboard write unavailable or permission denied; ignore safely without unhandled rejection
    }
  }

  const promptError = visualFieldErrors.backgroundPrompt
  const providerError = visualFieldErrors.visualProvider
  const modelError = visualFieldErrors.visualModel
  const negPromptError = visualFieldErrors.negativePrompt
  const seedError = visualFieldErrors.visualSeed
  const hasPrimaryError = Boolean(promptError || providerError || modelError)
  const hasAdvancedErrors =
    supportsAdvancedControls &&
    !hasPrimaryError &&
    Boolean(negPromptError || seedError)
  const isAdvancedExpanded = showAdvanced || hasAdvancedErrors

  useEffect(() => {
    if (validationAttemptCount <= 0) return
    if (validationAttemptCount === lastHandledAttemptRef.current) return
    lastHandledAttemptRef.current = validationAttemptCount

    const targetEntry = recoveryFieldKey
      ? STEP3_DOM_FIELD_ORDER.find(entry => {
          if (entry.inAdvancedPanel && !supportsAdvancedControls) return false
          return (
            entry.key === recoveryFieldKey &&
            Boolean(visualFieldErrors[entry.key])
          )
        })
      : STEP3_DOM_FIELD_ORDER.find(entry => {
          if (entry.inAdvancedPanel && !supportsAdvancedControls) return false
          return Boolean(visualFieldErrors[entry.key])
        })

    if (targetEntry) {
      if (targetEntry.inAdvancedPanel && !isAdvancedExpanded) {
        pendingFocusTargetRef.current = targetEntry
        setShowAdvanced(true)
        return
      }
      pendingFocusTargetRef.current = null
      const targetEl = document.getElementById(targetEntry.elementId)
      if (isStep3FocusableElement(targetEl)) {
        targetEl.focus()
        onValidationFocusResolved?.()
        return
      }
    }

    pendingFocusTargetRef.current = null
    if (
      visualGenerationError &&
      isStep3FocusableElement(errorBannerRef.current)
    ) {
      errorBannerRef.current.focus()
      onValidationFocusResolved?.()
      return
    }

    onValidationFocusFallback?.()
  }, [
    isAdvancedExpanded,
    onValidationFocusFallback,
    onValidationFocusResolved,
    recoveryFieldKey,
    supportsAdvancedControls,
    validationAttemptCount,
    visualFieldErrors,
    visualGenerationError
  ])

  useEffect(() => {
    const pending = pendingFocusTargetRef.current
    if (!pending || !isAdvancedExpanded) return
    pendingFocusTargetRef.current = null
    if (visualFieldErrors[pending.key]) {
      const targetEl = document.getElementById(pending.elementId)
      if (isStep3FocusableElement(targetEl)) {
        targetEl.focus()
        onValidationFocusResolved?.()
        return
      }
    }
    if (
      visualGenerationError &&
      isStep3FocusableElement(errorBannerRef.current)
    ) {
      errorBannerRef.current.focus()
      onValidationFocusResolved?.()
      return
    }
    onValidationFocusFallback?.()
  }, [
    isAdvancedExpanded,
    onValidationFocusFallback,
    onValidationFocusResolved,
    visualFieldErrors,
    visualGenerationError
  ])

  return (
    <div className="ad-properties-container space-y-3.5">
      {/* Main Visual Generation Configuration & Preview Card */}
      <Card className="border-border bg-card shadow-surface overflow-hidden">
        <CardHeader className="border-border/70 border-b px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="gold" className="text-xs font-medium">
                Step 3 of 4
              </Badge>
              {selectedBackground && (
                <Badge variant="blue" className="gap-1 text-xs font-medium">
                  <IconCheck
                    aria-hidden="true"
                    className="text-brand-blue-strong size-3"
                  />
                  Generated with{" "}
                  {getProviderDisplayName(
                    selectedBackground.providerUsed ??
                      getVisualProviderForModel(selectedBackground.modelUsed)
                  )}
                </Badge>
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onPrevStep}
              disabled={isGeneratingVisual}
            >
              <IconArrowLeft aria-hidden="true" className="mr-1.5 size-3.5" />
              Back to Ad Copy
            </Button>
          </div>
          <CardTitle className="mt-2 text-lg font-semibold tracking-tight">
            Background Visual Generation
          </CardTitle>
          <CardDescription className="text-xs">
            Refine your visual diffusion prompt and generate a commercial background tailored to your selected format using {providerDisplayName}.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4 px-4 pb-4 pt-3.5">
          {/* Format Summary Bar */}
          <div className="ad-prop-grid-3 border-border bg-secondary/50 rounded-lg border p-3 text-xs">
            <div className="min-w-0">
              <span className="text-muted-foreground block text-[11px]">
                Advertisement Format
              </span>
              <span className="text-foreground font-semibold">
                {currentFormat.label}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-muted-foreground block text-[11px]">
                Target Dimensions
              </span>
              <span className="text-foreground font-mono font-medium">
                {currentFormat.width} × {currentFormat.height} px
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-muted-foreground block text-[11px]">
                {activeProvider === "cloudflare"
                  ? "Cloudflare Target Dimensions"
                  : "Stability AI Aspect Ratio"}
              </span>
              <span className="text-foreground break-words font-medium">
                {activeProvider === "cloudflare"
                  ? `${cloudflareDimensions.width} × ${cloudflareDimensions.height} px (${cloudflareDimensions.aspectRatio})`
                  : `${stabilityAspectRatio}${config.format === "landscape" ? " (fitted to 1.91:1)" : ""}`}
              </span>
            </div>
          </div>

          {/* Error Banner */}
          {visualGenerationError && (
            <div
              ref={errorBannerRef}
              role="alert"
              tabIndex={-1}
              className="border-destructive/40 bg-destructive/10 text-destructive ring-offset-background focus-visible:ring-ring flex items-start gap-3 rounded-lg border p-3.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            >
              <IconAlertCircle className="mt-0.5 size-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">Visual Generation Error</p>
                <p className="text-muted-foreground mt-0.5 break-words">{visualGenerationError}</p>
              </div>
            </div>
          )}

          {/* Stale Background Warning (Prompt or Format Changed After Generation) */}
          {selectedBackground && isVisualStale && (
            <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <IconAlertTriangle
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-amber-700"
                  />
                  <div role="status">
                    <p className="font-semibold">
                      Selected Background Out of Sync
                    </p>
                    <p className="mt-0.5 leading-relaxed text-amber-800">
                      {isVisualPromptStale && isVisualFormatStale
                        ? `Both the background prompt and creative format (${AD_FORMATS[selectedBackground.formatUsed].label} → ${currentFormat.label}) have changed since this image was generated.`
                        : isVisualFormatStale
                          ? `The selected background was generated for ${AD_FORMATS[selectedBackground.formatUsed].label}, but your current format is ${currentFormat.label}.`
                          : "Your background prompt has been edited since the selected background image was generated."}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isVisualPromptStale && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isGeneratingVisual}
                      onClick={onRevertPromptToSelected}
                      className="bg-card h-7 border-amber-300 text-xs text-amber-900 hover:bg-amber-100"
                    >
                      Revert Prompt
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isGeneratingVisual}
                    onClick={onGenerateVisual}
                    className="bg-card h-7 border-amber-300 text-xs font-medium text-amber-900 hover:bg-amber-100"
                  >
                    <IconRefresh aria-hidden="true" className="mr-1.5 size-3" />
                    Regenerate Background
                  </Button>
                </div>
              </div>

              <div className="flex items-center gap-2 border-t border-amber-200 pt-2.5">
                <Checkbox
                  id="acknowledge-stale-visual"
                  checked={staleVisualAcknowledged}
                  disabled={isGeneratingVisual}
                  onCheckedChange={checked =>
                    onAcknowledgeStaleVisual(checked === true)
                  }
                />
                <Label
                  htmlFor="acknowledge-stale-visual"
                  className="cursor-pointer text-xs font-normal text-amber-900"
                >
                  Keep selected background anyway for the composition stage
                </Label>
              </div>
            </div>
          )}

          {/* Editable Background Prompt */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="visual-bg-prompt"
                className="flex items-center gap-1.5 text-xs font-semibold"
              >
                <IconWand aria-hidden="true" className="text-brand-blue-strong size-3.5" />
                Background Generation Prompt{" "}
                <span className="text-destructive">*</span>
              </Label>
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "text-[10px]",
                    backgroundPrompt.length > MAX_BACKGROUND_PROMPT_LENGTH
                      ? "text-destructive font-semibold"
                      : "text-muted-foreground"
                  )}
                >
                  {backgroundPrompt.length}/{MAX_BACKGROUND_PROMPT_LENGTH}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-5"
                  onClick={handleCopyPrompt}
                  title="Copy background prompt"
                  aria-label="Copy background prompt"
                >
                  {copiedPrompt ? (
                    <IconCheck aria-hidden="true" className="size-3 text-emerald-700" />
                  ) : (
                    <IconCopy aria-hidden="true" className="text-muted-foreground size-3" />
                  )}
                </Button>
              </div>
            </div>
            <p
              id="visual-bg-prompt-help"
              className="text-muted-foreground text-[11px]"
            >
              Describe the scene, lighting, surface texture, and mood. Built-in safeguards keep the canvas free of embedded text or watermarks.
            </p>
            <Textarea
              id="visual-bg-prompt"
              name="backgroundPrompt"
              value={backgroundPrompt}
              onChange={e => onBackgroundPromptChange(e.target.value)}
              placeholder="Describe the commercial studio background, lighting, textures, and composition..."
              rows={4}
              maxLength={MAX_BACKGROUND_PROMPT_LENGTH}
              required
              disabled={isGeneratingVisual}
              aria-invalid={Boolean(promptError)}
              aria-describedby={
                promptError
                  ? "visual-bg-prompt-help visual-bg-prompt-error"
                  : "visual-bg-prompt-help"
              }
              className={cn(
                "min-h-[104px] resize-y text-sm leading-relaxed",
                promptError && "border-destructive focus-visible:ring-destructive"
              )}
            />
            {promptError && (
              <p
                id="visual-bg-prompt-error"
                role="alert"
                className="text-destructive flex items-start gap-1 break-words text-xs"
              >
                <IconAlertCircle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                {promptError}
              </p>
            )}
            {selectedBackground && isVisualPromptStale && (
              <p className="border-border bg-secondary/60 text-muted-foreground break-words rounded border px-2.5 py-1.5 text-[11px]">
                <span className="text-foreground font-medium">
                  Prompt used for selected image:{" "}
                </span>
                {selectedBackground.promptUsed}
              </p>
            )}
          </div>

          {/* Provider Selection */}
          <fieldset className="border-border/70 space-y-2 border-t pt-4">
            <legend className="text-foreground text-xs font-semibold">
              Image Generation Provider
            </legend>
            <div className="ad-prop-grid-2">
              {VISUAL_PROVIDER_OPTIONS.map(providerOpt => {
                const isSelected = activeProvider === providerOpt.id
                return (
                  <label
                    key={providerOpt.id}
                    className={cn(
                      "focus-within:ring-ring focus-within:ring-offset-background relative flex cursor-pointer flex-col items-start rounded-lg border p-3 text-left transition-colors focus-within:ring-2 focus-within:ring-offset-2",
                      isGeneratingVisual && "cursor-not-allowed opacity-50",
                      isSelected
                        ? "border-brand-gold bg-brand-gold-subtle/60 shadow-surface ring-brand-gold/25 ring-1"
                        : "border-border bg-card hover:border-brand-blue/50 hover:bg-secondary/40"
                    )}
                  >
                    <input
                      type="radio"
                      name="visualProvider"
                      value={providerOpt.id}
                      checked={isSelected}
                      disabled={isGeneratingVisual}
                      onChange={() => onVisualProviderChange?.(providerOpt.id)}
                      className="sr-only"
                    />
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-foreground text-xs font-semibold">
                        {providerOpt.name}
                      </span>
                      {isSelected && (
                        <Badge variant="gold" className="h-4 px-1.5 text-[10px]">
                          Selected
                        </Badge>
                      )}
                    </div>
                    <span className="text-muted-foreground mt-1 text-[11px]">
                      {providerOpt.description}
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          {/* Provider-Aware Model Selection */}
          <fieldset className="space-y-2">
            <legend className="text-foreground text-xs font-semibold">
              {activeProvider === "cloudflare"
                ? "Cloudflare Workers AI Model"
                : "Stability AI Model"}
            </legend>
            <div className="ad-prop-grid-2">
              {visibleModels.map(option => {
                const isSelected = visualModel === option.modelId
                return (
                  <label
                    key={option.modelId}
                    className={cn(
                      "focus-within:ring-ring focus-within:ring-offset-background relative flex min-w-0 cursor-pointer flex-col items-start rounded-lg border p-3 text-left transition-colors focus-within:ring-2 focus-within:ring-offset-2",
                      isGeneratingVisual && "cursor-not-allowed opacity-50",
                      isSelected
                        ? "border-brand-gold bg-brand-gold-subtle/60 shadow-surface ring-brand-gold/25 ring-1"
                        : "border-border bg-card hover:border-brand-blue/50 hover:bg-secondary/40"
                    )}
                  >
                    <input
                      type="radio"
                      name={
                        activeProvider === "cloudflare"
                          ? "cloudflareModel"
                          : "stabilityModel"
                      }
                      value={option.modelId}
                      checked={isSelected}
                      disabled={isGeneratingVisual}
                      onChange={() => onVisualModelChange(option.modelId)}
                      className="sr-only"
                    />
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-foreground text-xs font-semibold">
                        {option.displayName}
                      </span>
                      {isSelected && (
                        <Badge variant="gold" className="h-4 shrink-0 px-1.5 text-[10px]">
                          Selected
                        </Badge>
                      )}
                    </div>
                    {activeProvider === "cloudflare" && (
                      <code className="text-muted-foreground mt-0.5 break-all text-[10px]">
                        {option.modelId}
                      </code>
                    )}
                    <span className="text-muted-foreground mt-1 text-[11px]">
                      {option.description}
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          {/* Capability-Aware Advanced Controls or Limitations Notice */}
          {supportsAdvancedControls ? (
            <div className="border-border bg-secondary/35 rounded-lg border">
              <button
                type="button"
                aria-expanded={isAdvancedExpanded}
                aria-controls="visual-advanced-options"
                onClick={() => {
                  if (!hasAdvancedErrors) {
                    setShowAdvanced(prev => !prev)
                  }
                }}
                className="text-foreground hover:bg-secondary/60 ring-offset-background focus-visible:ring-ring flex w-full items-center justify-between rounded-lg px-4 py-2.5 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              >
                <span>Advanced Generation Options (Negative Prompt & Seed)</span>
                {isAdvancedExpanded ? (
                  <IconChevronUp className="text-muted-foreground size-4" />
                ) : (
                  <IconChevronDown className="text-muted-foreground size-4" />
                )}
              </button>

              {isAdvancedExpanded && (
                <div
                  id="visual-advanced-options"
                  className="ad-prop-grid-2 border-t p-4"
                >
                  <div className="ad-prop-span-2 min-w-0 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label
                        htmlFor="visual-negative-prompt"
                        className="text-xs font-medium"
                      >
                        Additional Exclusions (Optional)
                      </Label>
                      <span className="text-muted-foreground text-[10px]">
                        {negativePrompt.length}/500
                      </span>
                    </div>
                    <Input
                      id="visual-negative-prompt"
                      name="negativePrompt"
                      value={negativePrompt}
                      onChange={e => onNegativePromptChange(e.target.value)}
                      placeholder="e.g., cluttered objects, neon colors, people, dark shadows"
                      maxLength={500}
                      disabled={isGeneratingVisual}
                      aria-invalid={Boolean(negPromptError)}
                      aria-describedby={
                        negPromptError
                          ? "visual-negative-prompt-error"
                          : "visual-negative-prompt-help"
                      }
                    />
                    <p
                      id="visual-negative-prompt-help"
                      className="text-muted-foreground text-[11px]"
                    >
                      Appended to default typography, watermark, and logo suppression rules.
                    </p>
                    {negPromptError && (
                      <p
                        id="visual-negative-prompt-error"
                        role="alert"
                        className="text-destructive break-words text-xs"
                      >
                        {negPromptError}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label
                      htmlFor="visual-seed-input"
                      className="text-xs font-medium"
                    >
                      Generation Seed (Optional)
                    </Label>
                    <Input
                      id="visual-seed-input"
                      name="visualSeed"
                      type="text"
                      inputMode="numeric"
                      value={visualSeed}
                      onChange={e => onVisualSeedChange(e.target.value)}
                      placeholder="Random if left blank (0 – 4294967295)"
                      disabled={isGeneratingVisual}
                      aria-invalid={Boolean(seedError)}
                      aria-describedby={
                        seedError ? "visual-seed-error" : "visual-seed-help"
                      }
                    />
                    <p
                      id="visual-seed-help"
                      className="text-muted-foreground text-[11px]"
                    >
                      Reuse a seed to iterate consistently on prompt variations.
                    </p>
                    {seedError && (
                      <p
                        id="visual-seed-error"
                        role="alert"
                        className="text-destructive text-xs"
                      >
                        {seedError}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="border-border bg-secondary/50 flex items-start gap-2.5 rounded-lg border p-3.5 text-xs">
              <IconInfoCircle
                aria-hidden="true"
                className="text-muted-foreground mt-0.5 size-4 shrink-0"
              />
              <div className="space-y-1">
                <p className="text-foreground font-medium">
                  {activeCapability.displayName} Capabilities & Limitations
                </p>
                <p className="text-muted-foreground leading-relaxed">
                  {activeCapability.limitationsNote ||
                    "Negative prompts, manual seeds, and adjustable step counts are not supported for this model. Include any exclusion details directly in your background prompt above."}
                </p>
              </div>
            </div>
          )}

          {/* Preview / Loading / Trigger Area */}
          {isGeneratingVisual ? (
            <div
              role="progressbar"
              aria-label={`Generating background image with ${providerDisplayName}`}
              className="border-brand-gold/40 bg-secondary/35 flex flex-col items-center justify-center rounded-lg border p-6 text-center"
            >
              <div
                className={cn(
                  "border-brand-gold/50 bg-card shadow-surface flex w-full flex-col items-center justify-center rounded-lg border-2 border-dashed p-6",
                  getAspectClass(config.format)
                )}
              >
                <div className="border-brand-gold/30 bg-brand-gold-subtle text-brand-gold-text shadow-surface mb-3 flex size-12 items-center justify-center rounded-full border">
                  <IconLoader2 aria-hidden="true" className="size-6 animate-spin" />
                </div>
                <p className="text-foreground text-sm font-semibold">
                  Rendering Background with {getModelDisplayName(visualModel)}
                </p>
                <p className="text-muted-foreground mt-1 max-w-xs text-xs">
                  {activeProvider === "cloudflare"
                    ? `Generating ${currentFormat.label} composition backdrop at ${cloudflareDimensions.width} × ${cloudflareDimensions.height} px. This usually takes a few seconds.`
                    : `Generating ${currentFormat.label} composition backdrop at ${stabilityAspectRatio} ratio. This usually takes 5–15 seconds.`}
                </p>
              </div>
              <Button
                type="button"
                disabled
                className="mt-4 gap-2"
              >
                <IconLoader2 aria-hidden="true" className="size-4 animate-spin" />
                Generating Background...
              </Button>
            </div>
          ) : selectedBackground ? (
            <div className="border-border bg-secondary/40 space-y-4 rounded-lg border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-foreground text-sm font-semibold">
                    Generated Background Preview
                  </h3>
                  <p className="text-muted-foreground text-[11px]">
                    Selected background is synced to the creative preview and reserved for Step 4 composition.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onGenerateVisual}
                  disabled={isGeneratingVisual}
                  className="gap-1.5 text-xs"
                >
                  <IconRefresh aria-hidden="true" className="size-3.5" />
                  Regenerate Background
                </Button>
              </div>

              {/* Aspect-Ratio Respecting Preview Frame (no crop/distortion) */}
              <div className="border-border bg-secondary/80 flex w-full items-center justify-center rounded-lg border p-4">
                <div
                  className={cn(
                    "border-border bg-card shadow-surface relative w-full overflow-hidden rounded-md border",
                    getAspectClass(selectedBackground.formatUsed)
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={selectedBackground.visual.dataUrl}
                    alt={`Generated ad background for ${config.productName || "campaign"} (${AD_FORMATS[selectedBackground.formatUsed].label})`}
                    className="size-full object-contain"
                  />
                </div>
              </div>

              {/* Technical Asset Metadata */}
              <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-normal">
                    {getModelDisplayName(selectedBackground.modelUsed)}
                  </Badge>
                  <Badge variant="outline" className="font-normal uppercase">
                    {selectedBackground.visual.format}
                  </Badge>
                  {selectedBackground.visual.width &&
                  selectedBackground.visual.height ? (
                    <Badge variant="outline" className="font-mono font-normal">
                      {selectedBackground.visual.width} × {selectedBackground.visual.height}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="font-normal">
                      Ratio: {selectedBackground.stabilityAspectRatio}
                    </Badge>
                  )}
                  {typeof selectedBackground.visual.seed === "number" && (
                    <Badge variant="outline" className="font-mono font-normal">
                      Seed: {selectedBackground.visual.seed}
                    </Badge>
                  )}
                </div>

                {supportsAdvancedControls &&
                  typeof selectedBackground.visual.seed === "number" && (
                    <button
                      type="button"
                      onClick={() =>
                        onVisualSeedChange(String(selectedBackground.visual.seed))
                      }
                      className="text-brand-blue-strong ring-offset-background focus-visible:ring-ring rounded-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                    >
                      Reuse seed for variations
                    </button>
                  )}
              </div>

              {/* Session Generated Variations Selector */}
              {generatedBackgrounds.length > 1 && (
                <div className="border-border/70 border-t pt-3">
                  <p className="text-muted-foreground mb-2 text-[11px] font-medium">
                    Session Variations ({generatedBackgrounds.length}) — click to select background:
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    {generatedBackgrounds.map((item, idx) => {
                      const isCurrent = item.id === selectedBackground.id
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={isCurrent}
                          aria-label={`Select generated background variation ${idx + 1}`}
                          onClick={() => onSelectBackground(item.id)}
                          className={cn(
                            "bg-card ring-offset-background focus-visible:ring-ring group relative size-16 overflow-hidden rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                            isCurrent
                              ? "border-brand-gold ring-brand-gold/30 shadow-surface ring-2"
                              : "border-border hover:border-brand-blue/60"
                          )}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={item.visual.dataUrl}
                            alt={`Background variation ${idx + 1}`}
                            className="size-full object-cover"
                          />
                          <span className="border-border/80 bg-card/90 text-foreground absolute bottom-1 left-1 rounded border px-1 font-mono text-[9px] font-medium">
                            #{idx + 1}
                          </span>
                          {isCurrent && (
                            <span className="bg-brand-gold text-brand-gold-foreground shadow-surface absolute right-1 top-1 flex size-4 items-center justify-center rounded-full">
                              <IconCheck aria-hidden="true" className="size-2.5" />
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="border-border bg-secondary/35 flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-5 text-center">
              <div className="border-brand-gold/30 bg-brand-gold-subtle text-brand-gold-text shadow-surface mb-3 flex size-12 items-center justify-center rounded-full border">
                <IconPhoto aria-hidden="true" className="size-6" />
              </div>
              <h3 className="text-foreground text-base font-semibold">
                Ready to Generate Background Visual
              </h3>
              <p className="text-muted-foreground mt-1 max-w-md text-xs">
                {activeProvider === "cloudflare" ? (
                  <>
                    Cloudflare Workers AI ({activeCapability.displayName}) will generate a clean background scene at{" "}
                    <span className="text-foreground font-mono font-medium">
                      {cloudflareDimensions.width} × {cloudflareDimensions.height} px
                    </span>{" "}
                    matching your prompt above.
                  </>
                ) : (
                  <>
                    Stability AI will generate a text-free background scene at{" "}
                    <span className="text-foreground font-medium">
                      {stabilityAspectRatio}
                    </span>{" "}
                    aspect ratio matching your prompt above.
                  </>
                )}
              </p>
              <Button
                type="button"
                size="sm"
                onClick={onGenerateVisual}
                disabled={isGeneratingVisual}
                className="mt-5 gap-2"
              >
                <IconSparkles aria-hidden="true" className="text-brand-gold size-4" />
                Generate Background with {providerDisplayName}
              </Button>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="border-border/70 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onPrevStep}
              disabled={isGeneratingVisual}
            >
              <IconArrowLeft aria-hidden="true" className="mr-1.5 size-3.5" />
              Back to Ad Copy
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={onNextStep}
              disabled={isGeneratingVisual}
              className="h-auto min-h-9 w-full gap-2 whitespace-normal py-1.5 text-center sm:w-auto"
            >
              Continue to Composition & Export
              <IconArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
