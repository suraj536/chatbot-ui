"use client"

import React, { FC, useEffect, useRef, useState } from "react"
import {
  AD_FORMATS,
  CLOUDFLARE_COPY_MODEL_OPTIONS,
  CopyProvider,
  DEFAULT_COPY_PROVIDER,
  GEMINI_COPY_MODEL_OPTIONS,
  GeneratedAdCopy,
  getCopyProviderForModel,
  getDefaultCopyModelForProvider,
  isSupportedCopyModel,
  isSupportedCopyProvider,
  SupportedCopyModel,
  TEMPLATE_COPY_MODEL
} from "@/types/adcraft"
import {
  AdStudioConfig,
  CopyGenerationErrorDetails,
  EditableAdCopy,
  GeneratedCopyMetadata
} from "@/lib/adcraft/use-ad-studio"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { TextareaAutosize } from "@/components/ui/textarea-autosize"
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
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconCopy,
  IconInfoCircle,
  IconLoader2,
  IconRefresh,
  IconSparkles,
  IconWand
} from "@tabler/icons-react"
import { cn } from "@/lib/utils"

const COPY_PROVIDER_OPTIONS: Array<{
  id: CopyProvider
  name: string
  badge: string
  description: string
}> = [
  {
    id: "cloudflare",
    name: "Cloudflare Workers AI",
    badge: "Primary",
    description: "Fast Meta Llama structured copy generation with JSON schema mode"
  },
  {
    id: "gemini",
    name: "Google Gemini",
    badge: "Backup",
    description: "Alternative cloud LLM via Gemini SSE streaming"
  },
  {
    id: "template",
    name: "Deterministic Template",
    badge: "Non-AI",
    description: "Instant rule-based draft using strictly your Step 1 product inputs"
  }
]

function getCopyProviderDisplayName(provider: CopyProvider): string {
  if (provider === "gemini") return "Google Gemini"
  if (provider === "template") return "Template Generator (Non-AI)"
  return "Cloudflare Workers AI"
}

interface Step2ValidationTarget {
  key: keyof EditableAdCopy
  elementId: string
}

const STEP2_DOM_FIELD_ORDER: readonly Step2ValidationTarget[] = [
  { key: "headline", elementId: "copy-headline" },
  { key: "primaryText", elementId: "copy-primaryText" },
  { key: "description", elementId: "copy-description" },
  { key: "callToAction", elementId: "copy-callToAction" },
  { key: "backgroundPrompt", elementId: "copy-backgroundPrompt" }
]

function isStep2FocusableElement(
  el: HTMLElement | null
): el is HTMLElement {
  if (!el || el.hidden || el.getAttribute("aria-hidden") === "true") {
    return false
  }
  const maybeDisableable = el as HTMLInputElement
  return !maybeDisableable.disabled
}

function focusWithoutScroll(el: HTMLElement | null) {
  if (!el) return
  try {
    el.focus({ preventScroll: true })
  } catch {
    el.focus()
  }
}

export interface AdStudioCopyStepProps {
  workspaceId: string
  config: AdStudioConfig
  copyProvider?: CopyProvider
  copyModel?: SupportedCopyModel
  generatedCopy: GeneratedAdCopy | null
  generatedCopyMeta?: GeneratedCopyMetadata | null
  editableCopy: EditableAdCopy
  isGeneratingCopy: boolean
  copyGenerationError: string | null
  copyGenerationErrorDetails?: CopyGenerationErrorDetails | null
  copyFieldErrors?: Record<string, string>
  validationAttemptCount?: number
  recoveryFieldKey?: string | null
  onValidationFocusFallback?: () => void
  onValidationFocusResolved?: () => void
  isCopyStale: boolean
  onCopyProviderChange?: (provider: CopyProvider) => void
  onCopyModelChange?: (model: SupportedCopyModel) => void
  onCopyFieldChange: (field: keyof EditableAdCopy, value: string) => void
  onSelectHeadlineAlternative: (headline: string) => void
  onSelectCopyAlternative: (primaryText: string) => void
  onGenerateCopy: (override?: {
    provider?: CopyProvider
    model?: SupportedCopyModel
  }) => Promise<boolean>
  onPrevStep: () => void
  onNextStep: () => void
}

export const AdStudioCopyStep: FC<AdStudioCopyStepProps> = ({
  workspaceId,
  config,
  copyProvider,
  copyModel,
  generatedCopy,
  generatedCopyMeta,
  editableCopy,
  isGeneratingCopy,
  copyGenerationError,
  copyGenerationErrorDetails,
  copyFieldErrors = {},
  validationAttemptCount = 0,
  recoveryFieldKey,
  onValidationFocusFallback,
  onValidationFocusResolved,
  isCopyStale,
  onCopyProviderChange,
  onCopyModelChange,
  onCopyFieldChange,
  onSelectHeadlineAlternative,
  onSelectCopyAlternative,
  onGenerateCopy,
  onPrevStep,
  onNextStep
}) => {
  const [copiedField, setCopiedField] = useState<string | null>(null)
  const errorBannerRef = useRef<HTMLDivElement | null>(null)
  const retryButtonRef = useRef<HTMLButtonElement | null>(null)
  const lastHandledAttemptRef = useRef<number>(0)
  const prevIsGeneratingCopyRef = useRef<boolean>(isGeneratingCopy)

  useEffect(() => {
    if (validationAttemptCount <= 0) return
    if (validationAttemptCount === lastHandledAttemptRef.current) return
    lastHandledAttemptRef.current = validationAttemptCount

    const targetEntry = recoveryFieldKey
      ? STEP2_DOM_FIELD_ORDER.find(
          entry =>
            entry.key === recoveryFieldKey &&
            Boolean(copyFieldErrors[entry.key])
        )
      : STEP2_DOM_FIELD_ORDER.find(entry => Boolean(copyFieldErrors[entry.key]))

    if (targetEntry) {
      const targetEl = document.getElementById(targetEntry.elementId)
      if (isStep2FocusableElement(targetEl)) {
        targetEl.focus()
        onValidationFocusResolved?.()
        return
      }
    }

    if (copyGenerationError && isStep2FocusableElement(errorBannerRef.current)) {
      errorBannerRef.current.focus()
      onValidationFocusResolved?.()
      return
    }

    onValidationFocusFallback?.()
  }, [
    copyFieldErrors,
    copyGenerationError,
    onValidationFocusFallback,
    onValidationFocusResolved,
    recoveryFieldKey,
    validationAttemptCount
  ])

  useEffect(() => {
    const wasGenerating = prevIsGeneratingCopyRef.current
    prevIsGeneratingCopyRef.current = isGeneratingCopy

    if (!wasGenerating || isGeneratingCopy) {
      return
    }

    const isGenerationApiError =
      Boolean(copyGenerationError) &&
      (Boolean(copyGenerationErrorDetails) ||
        Object.keys(copyFieldErrors).length === 0)

    if (!isGenerationApiError) {
      return
    }

    const focusTarget = isStep2FocusableElement(retryButtonRef.current)
      ? retryButtonRef.current
      : errorBannerRef.current
    focusWithoutScroll(focusTarget)
  }, [
    copyFieldErrors,
    copyGenerationError,
    copyGenerationErrorDetails,
    isGeneratingCopy
  ])

  const headlineError = copyFieldErrors.headline
  const primaryTextError = copyFieldErrors.primaryText
  const descriptionError = copyFieldErrors.description
  const ctaError = copyFieldErrors.callToAction
  const bgPromptError = copyFieldErrors.backgroundPrompt
  const isPureFieldValidationError =
    Object.keys(copyFieldErrors).length > 0 && !copyGenerationErrorDetails
  const currentFormat = AD_FORMATS[config.format]
  const activeProvider: CopyProvider = isSupportedCopyProvider(copyProvider)
    ? copyProvider
    : isSupportedCopyModel(copyModel)
      ? getCopyProviderForModel(copyModel)
      : DEFAULT_COPY_PROVIDER
  const selectedCopyModel: SupportedCopyModel =
    isSupportedCopyModel(copyModel) &&
    getCopyProviderForModel(copyModel) === activeProvider
      ? copyModel
      : getDefaultCopyModelForProvider(activeProvider)
  const activeModelOptions =
    activeProvider === "gemini"
      ? GEMINI_COPY_MODEL_OPTIONS
      : activeProvider === "cloudflare"
        ? CLOUDFLARE_COPY_MODEL_OPTIONS
        : []
  const selectedModelMeta =
    activeModelOptions.find(option => option.id === selectedCopyModel) ||
    activeModelOptions[0]
  const providerDisplayName = getCopyProviderDisplayName(activeProvider)

  const formatDurationLabel = (ms: number) =>
    ms >= 1000 && ms % 1000 === 0 ? `${ms / 1000}s` : `${ms}ms`

  const renderCopyErrorBanner = (title: string) => {
    if (!copyGenerationError) return null
    const errorCode = copyGenerationErrorDetails?.code
    const requestId = copyGenerationErrorDetails?.requestId
    const failedProvider = copyGenerationErrorDetails?.provider ?? activeProvider
    const upstreamStatus = copyGenerationErrorDetails?.upstreamStatus
    const providerErrorCode = copyGenerationErrorDetails?.providerErrorCode
    const providerReason = copyGenerationErrorDetails?.providerReason
    const retryCount = copyGenerationErrorDetails?.retryCount
    const modelId = copyGenerationErrorDetails?.modelId
    const timeoutMs = copyGenerationErrorDetails?.timeoutMs
    const failurePhase = copyGenerationErrorDetails?.failurePhase
    const attempt = copyGenerationErrorDetails?.attempt
    const headersDurationMs = copyGenerationErrorDetails?.headersDurationMs
    const streamDurationMs = copyGenerationErrorDetails?.streamDurationMs
    const finishReason = copyGenerationErrorDetails?.finishReason
    const displayMessage =
      errorCode === "UPSTREAM_SERVICE_UNAVAILABLE" &&
      copyGenerationError ===
        "Google Gemini service is temporarily unavailable. Please try again shortly."
        ? "Gemini is temporarily unavailable. Please retry shortly."
        : copyGenerationError
    const diagnosticParts = [
      `Provider: ${getCopyProviderDisplayName(failedProvider)}`,
      modelId ? `Model: ${modelId}` : null,
      errorCode ? `Error: ${errorCode}` : null,
      failurePhase ? `Phase: ${failurePhase}` : null,
      finishReason ? `Finish Reason: ${finishReason}` : null,
      typeof timeoutMs === "number"
        ? `Timeout: ${formatDurationLabel(timeoutMs)}`
        : null,
      typeof attempt === "number" ? `Attempt: ${attempt}` : null,
      typeof headersDurationMs === "number"
        ? `Headers: ${headersDurationMs}ms`
        : null,
      typeof streamDurationMs === "number"
        ? `Stream: ${streamDurationMs}ms`
        : null,
      typeof upstreamStatus === "number" ? `Upstream HTTP: ${upstreamStatus}` : null,
      providerErrorCode !== undefined && providerErrorCode !== null
        ? `Provider Code: ${providerErrorCode}`
        : null,
      typeof retryCount === "number" && retryCount > 0
        ? `Retries: ${retryCount}`
        : null,
      requestId ? `Request ID: ${requestId}` : null
    ].filter(Boolean)

    const showDiagnosticMetadata = !isPureFieldValidationError

    return (
      <div
        ref={errorBannerRef}
        role="alert"
        tabIndex={-1}
        className="border-destructive/40 bg-destructive/10 text-destructive ring-offset-background focus-visible:ring-ring flex items-start gap-3 rounded-lg border p-3.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
      >
        <IconAlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="font-semibold">{title}</p>
            <p className="text-muted-foreground mt-0.5 break-words">{displayMessage}</p>
            {showDiagnosticMetadata && diagnosticParts.length > 0 && (
              <p className="text-muted-foreground mt-1.5 break-all font-mono text-[11px]">
                {diagnosticParts.join(". ")}
              </p>
            )}
            {showDiagnosticMetadata && providerReason && (
              <p className="text-muted-foreground/90 mt-1 break-words text-[11px]">
                Details: {providerReason}
              </p>
            )}
          </div>
          {!isPureFieldValidationError && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <Button
                ref={retryButtonRef}
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onGenerateCopy()}
                className="bg-card text-foreground h-7 text-[11px]"
              >
                <IconRefresh aria-hidden="true" className="mr-1 size-3" />
                Retry {activeProvider === "gemini" ? "Gemini" : activeProvider === "cloudflare" ? "Cloudflare AI" : "Template"}
              </Button>
              {activeProvider !== "gemini" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onGenerateCopy({ provider: "gemini" })}
                  className="bg-card text-foreground h-7 text-[11px]"
                >
                  Use Backup: Google Gemini
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onGenerateCopy({ provider: "cloudflare" })}
                  className="bg-card text-foreground h-7 text-[11px]"
                >
                  Use Primary: Cloudflare AI
                </Button>
              )}
              {activeProvider !== "template" && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    onGenerateCopy({
                      provider: "template",
                      model: TEMPLATE_COPY_MODEL
                    })
                  }
                  className="text-muted-foreground hover:text-foreground h-7 text-[11px]"
                >
                  Use Template Draft (Non-AI)
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    )
  }

  const renderProviderSelector = (groupName: string) => (
    <fieldset className="space-y-2 text-left">
      <legend className="text-foreground text-xs font-semibold">
        Copy Generation Provider
      </legend>
      <div className="grid grid-cols-1 gap-2">
        {COPY_PROVIDER_OPTIONS.map(opt => {
          const isSelected = activeProvider === opt.id
          return (
            <label
              key={opt.id}
              className={cn(
                "focus-within:ring-ring focus-within:ring-offset-background relative flex cursor-pointer flex-col items-start rounded-lg border p-2.5 text-left transition-colors focus-within:ring-2 focus-within:ring-offset-2",
                isSelected
                  ? "border-brand-gold bg-brand-gold-subtle/60 shadow-surface ring-brand-gold/25 ring-1"
                  : "border-border bg-card hover:border-brand-blue/50 hover:bg-secondary/40"
              )}
            >
              <input
                type="radio"
                name={groupName}
                value={opt.id}
                checked={isSelected}
                onChange={() => onCopyProviderChange?.(opt.id)}
                className="sr-only"
              />
              <div className="flex w-full flex-wrap items-center justify-between gap-1.5">
                <span className="text-foreground text-xs font-semibold">
                  {opt.name}
                </span>
                <Badge
                  variant={isSelected ? "gold" : "outline"}
                  className="h-4 shrink-0 px-1.5 text-[10px]"
                >
                  {opt.badge}
                </Badge>
              </div>
              <span className="text-muted-foreground mt-1 text-[11px]">
                {opt.description}
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )

  const renderModelSelector = (selectId: string, compact = false) => {
    if (activeProvider === "template") {
      return (
        <div
          className={cn(
            "border-border bg-secondary/50 rounded-md border px-3 py-2 text-left text-[11px]",
            compact ? "w-full min-w-0" : "mx-auto w-full max-w-md"
          )}
        >
          <p className="text-foreground font-medium">
            Deterministic Template Mode (Non-AI)
          </p>
          <p className="text-muted-foreground mt-0.5">
            Builds structured copy strictly from your Step 1 inputs without external AI calls.
          </p>
        </div>
      )
    }

    const labelText =
      activeProvider === "gemini" ? "Gemini Model (Backup)" : "Cloudflare AI Model (Primary)"
    const ariaLabelText =
      activeProvider === "gemini" ? "Gemini Copy Model" : "Cloudflare Copy Model"

    return (
      <div
        className={cn(
          "min-w-0 space-y-1.5 text-left",
          compact ? "w-full" : "mx-auto w-full max-w-md"
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
          <Label htmlFor={selectId} className="text-xs font-semibold">
            {labelText}
          </Label>
          <span className="text-muted-foreground max-w-full truncate font-mono text-[11px]">
            {selectedCopyModel}
          </span>
        </div>
        <select
          id={selectId}
          aria-label={ariaLabelText}
          value={selectedCopyModel}
          onChange={e => onCopyModelChange?.(e.target.value as SupportedCopyModel)}
          className="border-input bg-card text-foreground shadow-surface ring-offset-background focus-visible:ring-ring flex h-9 w-full min-w-0 max-w-full rounded-md border px-3 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
        >
          {activeModelOptions.map(option => (
            <option key={option.id} value={option.id}>
              {option.label} ({option.id})
            </option>
          ))}
        </select>
        {!compact && selectedModelMeta && (
          <p className="text-muted-foreground text-[11px]">
            {selectedModelMeta.description}
          </p>
        )}
      </div>
    )
  }

  const handleCopyText = (fieldName: string, text: string) => {
    navigator.clipboard.writeText(text)
    setCopiedField(fieldName)
    setTimeout(() => {
      setCopiedField(null)
    }, 2000)
  }

  // ---------------------------------------------------------------------------
  // STATE A: Currently Generating (Loading State)
  // ---------------------------------------------------------------------------
  if (isGeneratingCopy) {
    return (
      <Card className="border-brand-gold/40 bg-card shadow-surface overflow-hidden">
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-testid="copy-generation-loading-status"
          className="sr-only"
        >
          {activeProvider === "template"
            ? "Building template advertising copy draft..."
            : `Generating advertising copy with ${providerDisplayName}...`}
        </div>
        <CardHeader className="border-border/70 border-b text-center">
          <div className="border-brand-gold/30 bg-brand-gold-subtle text-brand-gold-text shadow-surface mx-auto mb-3 flex size-14 items-center justify-center rounded-full border">
            <IconLoader2 aria-hidden="true" className="size-7 animate-spin" />
          </div>
          <CardTitle className="text-lg font-semibold tracking-tight">
            {activeProvider === "template"
              ? "Building Template Advertising Copy (Non-AI)"
              : activeProvider === "gemini"
                ? "Crafting Advertising Copy with Gemini"
                : "Crafting Advertising Copy with Cloudflare AI"}
          </CardTitle>
          <CardDescription className="text-xs">
            Analyzing your product details, target audience, and platform tone to write high-converting copy and visual prompts...
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <div className="border-border bg-secondary/50 space-y-3 rounded-lg border p-4">
            <div className="text-muted-foreground flex items-center gap-2 text-xs">
              <IconSparkles
                aria-hidden="true"
                className="text-brand-gold-text size-4 shrink-0"
              />
              <span>
                Applying {config.tone} tone for {config.platform} ({currentFormat.label}) with {selectedModelMeta ? selectedModelMeta.label : providerDisplayName}
              </span>
            </div>
            <div className="text-muted-foreground flex items-center gap-2 text-xs">
              <IconWand
                aria-hidden="true"
                className="text-brand-blue-strong size-4 shrink-0"
              />
              <span>Synthesizing headline, body, CTA and visual diffusion prompt</span>
            </div>
            <div className="text-muted-foreground flex items-center gap-2 text-xs">
              <IconCheck
                aria-hidden="true"
                className="size-4 shrink-0 text-emerald-700"
              />
              <span>Validating schema length constraints and text integrity</span>
            </div>
          </div>
          <div className="text-center">
            <p className="text-muted-foreground text-xs italic">
              {activeProvider === "gemini"
                ? "This usually takes a few seconds, or up to 45 seconds under high Gemini demand."
                : activeProvider === "template"
                  ? "Building deterministic template draft from your Step 1 configuration."
                  : "This usually takes a few seconds via Cloudflare Workers AI (up to 30 seconds)."}
            </p>
          </div>
        </CardContent>
      </Card>
    )
  }

  // ---------------------------------------------------------------------------
  // STATE B: Copy Not Yet Generated
  // ---------------------------------------------------------------------------
  if (!generatedCopy) {
    return (
      <Card className="border-border bg-card shadow-surface overflow-hidden">
        <CardHeader className="border-border/70 border-b px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="gold" className="text-xs font-medium">
              Step 2 of 4
            </Badge>
            <Button variant="ghost" size="sm" onClick={onPrevStep}>
              <IconArrowLeft aria-hidden="true" className="mr-1.5 size-3.5" />
              Back to Configuration
            </Button>
          </div>
          <CardTitle className="mt-2 text-lg font-semibold tracking-tight">
            {activeProvider === "template"
              ? "Generate Template Advertising Copy (Non-AI)"
              : "Generate AI Advertising Copy"}
          </CardTitle>
          <CardDescription className="text-xs">
            {activeProvider === "template"
              ? "Create deterministic advertising copy directly from your Step 1 product configuration without external AI calls."
              : `AdCraft AI connects to ${providerDisplayName} to transform your Step 1 product configuration into multi-channel ad copy, headline variations, and visual diffusion prompts.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3.5 px-4 pb-4 pt-3.5">
          {/* Error Banner if Previous Generation Failed */}
          {renderCopyErrorBanner("Copy Generation Error")}

          {/* Configuration Summary Card */}
          <div className="border-border bg-secondary/50 rounded-lg border p-3">
            <p className="text-foreground text-xs font-semibold">
              Parameters Configured in Step 1:
            </p>
            <div className="ad-prop-grid-2 mt-3 text-xs">
              <div className="min-w-0 break-words">
                <span className="text-muted-foreground">Product Name: </span>
                <span className="text-foreground font-medium">{config.productName || "—"}</span>
              </div>
              <div className="min-w-0">
                <span className="text-muted-foreground">Platform: </span>
                <span className="text-foreground font-medium capitalize">{config.platform}</span>
              </div>
              <div className="min-w-0">
                <span className="text-muted-foreground">Tone: </span>
                <span className="text-foreground font-medium capitalize">{config.tone}</span>
              </div>
              <div className="min-w-0">
                <span className="text-muted-foreground">Format: </span>
                <span className="text-foreground font-medium">{currentFormat.label} ({currentFormat.aspectRatio})</span>
              </div>
              {config.brandName && (
                <div className="min-w-0 break-words">
                  <span className="text-muted-foreground">Brand: </span>
                  <span className="text-foreground font-medium">{config.brandName}</span>
                </div>
              )}
              {config.targetAudience && (
                <div className="min-w-0 break-words">
                  <span className="text-muted-foreground">Target Audience: </span>
                  <span className="text-foreground font-medium">{config.targetAudience}</span>
                </div>
              )}
              {config.price && (
                <div className="min-w-0 break-words">
                  <span className="text-muted-foreground">Price: </span>
                  <span className="text-foreground font-medium">{config.price}</span>
                </div>
              )}
              {config.offer && (
                <div className="min-w-0 break-words">
                  <span className="text-muted-foreground">Offer: </span>
                  <span className="text-foreground font-medium">{config.offer}</span>
                </div>
              )}
              {config.productFeatures && config.productFeatures.length > 0 && (
                <div className="ad-prop-span-2 min-w-0 break-words">
                  <span className="text-muted-foreground">Key Features: </span>
                  <span className="text-foreground font-medium">{config.productFeatures.join(", ")}</span>
                </div>
              )}
            </div>
          </div>

          {/* Action Trigger Card */}
          <div className="border-border bg-secondary/35 flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-4 text-center">
            <div className="border-brand-gold/30 bg-brand-gold-subtle text-brand-gold-text shadow-surface mb-3 flex size-12 items-center justify-center rounded-full border">
              <IconSparkles aria-hidden="true" className="size-6" />
            </div>
            <h3 className="text-foreground text-base font-semibold">
              {activeProvider === "template"
                ? "Ready to Build Template Copy Draft (Non-AI)"
                : "Ready to Generate Advertising Copy"}
            </h3>
            <p className="text-muted-foreground mt-1 max-w-md text-xs">
              {activeProvider === "template"
                ? `Studio will deterministically format an editable draft tailored for ${config.platform} using your verified Step 1 details.`
                : `${providerDisplayName} will generate an engaging headline, body copy, description, call to action, and background generation prompt optimized for ${config.platform}.`}
            </p>
            <div className="mt-4 w-full space-y-4">
              {renderProviderSelector("copyProviderReady")}
              {renderModelSelector("copyModelSelect")}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <Button variant="outline" size="sm" onClick={onPrevStep}>
                <IconArrowLeft aria-hidden="true" className="mr-1.5 size-3.5" />
                Edit Settings
              </Button>
              <Button
                size="sm"
                onClick={() => onGenerateCopy()}
                className="h-auto min-h-9 gap-2 whitespace-normal py-1.5 text-center"
              >
                <IconSparkles aria-hidden="true" className="text-brand-gold size-4 shrink-0" />
                {activeProvider === "template"
                  ? "Generate Template Draft (Non-AI)"
                  : activeProvider === "gemini"
                    ? "Generate Ad Copy with Gemini"
                    : "Generate Ad Copy with Cloudflare AI"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    )
  }

  // ---------------------------------------------------------------------------
  // STATE C: Copy Generated & Editable
  // ---------------------------------------------------------------------------
  return (
    <div className="ad-properties-container space-y-3.5">
      {/* Stale Warning Banner if Step 1 Config Changed */}
      {isCopyStale && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <IconAlertTriangle aria-hidden="true" className="size-4 shrink-0 text-amber-700" />
            <span>
              Configuration parameters were modified in Step 1. Your generated copy may not reflect recent changes.
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onGenerateCopy()}
            className="bg-card h-7 shrink-0 border-amber-300 text-xs text-amber-900 hover:bg-amber-100"
          >
            <IconRefresh aria-hidden="true" className="mr-1.5 size-3" />
            Regenerate
          </Button>
        </div>
      )}

      {/* Non-AI Template Attribution Banner */}
      {generatedCopyMeta?.source === "template" && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900"
        >
          <IconInfoCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">
              Template-Generated Draft (Non-AI)
            </p>
            <p className="mt-0.5 text-amber-800">
              This copy was assembled deterministically from your Step 1 campaign inputs without calling Cloudflare AI or Google Gemini. You can edit any field below or regenerate with an AI provider.
            </p>
          </div>
        </div>
      )}

      {/* Error Banner if Step 2 Validation / Action Failed */}
      {renderCopyErrorBanner("Notice")}

      {/* Main Copy Review & Editing Card */}
      <Card className="border-border bg-card shadow-surface overflow-hidden">
        <CardHeader className="border-border/70 space-y-2.5 border-b px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="gold" className="text-xs font-medium">
                Step 2 of 4
              </Badge>
              {generatedCopyMeta?.source === "template" ? (
                <Badge
                  variant="outline"
                  className="gap-1 border-amber-300 bg-amber-50 text-xs font-medium text-amber-900"
                >
                  <IconInfoCircle aria-hidden="true" className="size-3 text-amber-700" />
                  Template Draft (Non-AI)
                </Badge>
              ) : (
                <Badge variant="blue" className="gap-1 text-xs font-medium">
                  <IconCheck aria-hidden="true" className="text-brand-blue-strong size-3" />
                  {generatedCopyMeta?.provider === "gemini"
                    ? "Generated with Gemini"
                    : "Generated with Cloudflare AI"}
                </Badge>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onGenerateCopy()}
              className="h-8 gap-1.5 text-xs"
            >
              <IconRefresh aria-hidden="true" className="size-3.5" />
              Regenerate Copy
            </Button>
          </div>
          <div>
            <CardTitle className="text-lg font-semibold tracking-tight">
              Review & Refine Advertising Copy
            </CardTitle>
            <CardDescription className="mt-1 text-xs">
              {generatedCopyMeta?.source === "template"
                ? "Edit the draft copy fields below or adjust visual direction before generating your background in Step 3."
                : "Fine-tune the editable copy fields below or apply an AI alternative. All updates sync with the creative frame in real time."}
            </CardDescription>
          </div>
          <div className="border-border bg-secondary/35 space-y-3 rounded-lg border p-3.5">
            {renderProviderSelector("copyProviderReview")}
            {renderModelSelector("copyModelSelectCompact", true)}
          </div>
        </CardHeader>

        <CardContent className="space-y-4 px-4 pb-4 pt-3.5">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-muted-foreground text-[11px] font-semibold uppercase tracking-wider">
                Editable Ad Copy Fields
              </p>
              <span className="text-muted-foreground text-[11px]">
                Live Blueprint Synced
              </span>
            </div>
          {/* Field 1: Headline */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="copy-headline" className="text-xs font-semibold">
                Headline <span className="text-destructive">*</span>
              </Label>
              <div className="flex items-center gap-2">
                <span className={cn(
                  "text-[10px]",
                  editableCopy.headline.length > 150 ? "text-destructive font-semibold" : "text-muted-foreground"
                )}>
                  {editableCopy.headline.length}/150
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-5"
                  onClick={() => handleCopyText("headline", editableCopy.headline)}
                  title="Copy headline"
                >
                  {copiedField === "headline" ? (
                    <IconCheck aria-hidden="true" className="size-3 text-emerald-700" />
                  ) : (
                    <IconCopy aria-hidden="true" className="text-muted-foreground size-3" />
                  )}
                </Button>
              </div>
            </div>
            <Input
              id="copy-headline"
              value={editableCopy.headline}
              onChange={(e) => onCopyFieldChange("headline", e.target.value)}
              placeholder="Catchy advertising headline..."
              maxLength={150}
              aria-required="true"
              aria-invalid={Boolean(headlineError)}
              aria-describedby={headlineError ? "copy-headline-error" : undefined}
              className={cn(
                "text-sm font-medium",
                headlineError && "border-destructive focus-visible:ring-destructive"
              )}
            />
            {headlineError && (
              <p
                id="copy-headline-error"
                role="alert"
                className="text-destructive flex items-center gap-1 text-xs"
              >
                <IconAlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
                {headlineError}
              </p>
            )}

            {/* Headline Alternatives Chips */}
            {generatedCopy.headlineAlternatives && generatedCopy.headlineAlternatives.length > 0 && (
              <div className="mt-2 space-y-1.5">
                <p className="text-muted-foreground text-[11px] font-medium">
                  Alternative Headlines (click to apply):
                </p>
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
                          "ring-offset-background focus-visible:ring-ring rounded-md border px-2.5 py-1 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                          isSelected
                            ? "border-brand-gold bg-brand-gold-subtle/70 text-foreground shadow-surface font-medium"
                            : "border-border bg-secondary/40 text-muted-foreground hover:border-brand-blue/50 hover:text-foreground"
                        )}
                      >
                        {isSelected && (
                          <IconCheck
                            aria-hidden="true"
                            className="text-brand-gold-text mr-1 inline size-3"
                          />
                        )}
                        {alt}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Field 2: Primary Text (Body) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="copy-primaryText" className="text-xs font-semibold">
                Primary Text (Body Copy) <span className="text-destructive">*</span>
              </Label>
              <div className="flex items-center gap-2">
                <span className={cn(
                  "text-[10px]",
                  editableCopy.primaryText.length > 600 ? "text-destructive font-semibold" : "text-muted-foreground"
                )}>
                  {editableCopy.primaryText.length}/600
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-5"
                  onClick={() => handleCopyText("primaryText", editableCopy.primaryText)}
                  title="Copy primary text"
                >
                  {copiedField === "primaryText" ? (
                    <IconCheck aria-hidden="true" className="size-3 text-emerald-700" />
                  ) : (
                    <IconCopy aria-hidden="true" className="text-muted-foreground size-3" />
                  )}
                </Button>
              </div>
            </div>
            <TextareaAutosize
              id="copy-primaryText"
              value={editableCopy.primaryText}
              onValueChange={(val) => onCopyFieldChange("primaryText", val)}
              placeholder="Persuasive advertising body text..."
              minRows={3}
              maxRows={6}
              maxLength={600}
              aria-required="true"
              aria-invalid={Boolean(primaryTextError)}
              aria-describedby={
                primaryTextError ? "copy-primaryText-error" : undefined
              }
              className={cn(
                "text-sm",
                primaryTextError &&
                  "border-destructive focus-visible:ring-destructive"
              )}
            />
            {primaryTextError && (
              <p
                id="copy-primaryText-error"
                role="alert"
                className="text-destructive flex items-center gap-1 text-xs"
              >
                <IconAlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
                {primaryTextError}
              </p>
            )}

            {/* Copy Alternatives Chips */}
            {generatedCopy.copyAlternatives && generatedCopy.copyAlternatives.length > 0 && (
              <div className="mt-2 space-y-1.5">
                <p className="text-muted-foreground text-[11px] font-medium">
                  Alternative Copy Variations (click to apply):
                </p>
                <div className="space-y-1.5">
                  {generatedCopy.copyAlternatives.map((alt, idx) => {
                    const isSelected = editableCopy.primaryText === alt
                    return (
                      <button
                        key={idx}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => onSelectCopyAlternative(alt)}
                        className={cn(
                          "ring-offset-background focus-visible:ring-ring w-full rounded-md border p-2.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                          isSelected
                            ? "border-brand-gold bg-brand-gold-subtle/70 text-foreground shadow-surface font-medium"
                            : "border-border bg-secondary/40 text-muted-foreground hover:border-brand-blue/50 hover:text-foreground"
                        )}
                      >
                        {isSelected && (
                          <IconCheck
                            aria-hidden="true"
                            className="text-brand-gold-text mr-1.5 inline size-3"
                          />
                        )}
                        {alt}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Field 3: Description */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="copy-description" className="text-xs font-semibold">
                Description (Subtext / Feature Hook) <span className="text-destructive">*</span>
              </Label>
              <div className="flex items-center gap-2">
                <span className={cn(
                  "text-[10px]",
                  editableCopy.description.length > 350 ? "text-destructive font-semibold" : "text-muted-foreground"
                )}>
                  {editableCopy.description.length}/350
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-5"
                  onClick={() => handleCopyText("description", editableCopy.description)}
                  title="Copy description"
                >
                  {copiedField === "description" ? (
                    <IconCheck aria-hidden="true" className="size-3 text-emerald-700" />
                  ) : (
                    <IconCopy aria-hidden="true" className="text-muted-foreground size-3" />
                  )}
                </Button>
              </div>
            </div>
            <TextareaAutosize
              id="copy-description"
              value={editableCopy.description}
              onValueChange={(val) => onCopyFieldChange("description", val)}
              placeholder="Short supporting description or product hook..."
              minRows={2}
              maxRows={4}
              maxLength={350}
              aria-required="true"
              aria-invalid={Boolean(descriptionError)}
              aria-describedby={
                descriptionError ? "copy-description-error" : undefined
              }
              className={cn(
                "text-sm",
                descriptionError &&
                  "border-destructive focus-visible:ring-destructive"
              )}
            />
            {descriptionError && (
              <p
                id="copy-description-error"
                role="alert"
                className="text-destructive flex items-center gap-1 text-xs"
              >
                <IconAlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
                {descriptionError}
              </p>
            )}
          </div>

          {/* Field 4: Call to Action (CTA) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="copy-callToAction" className="text-xs font-semibold">
                Call to Action (Button Text) <span className="text-destructive">*</span>
              </Label>
              <div className="flex items-center gap-2">
                <span className={cn(
                  "text-[10px]",
                  editableCopy.callToAction.length > 60 ? "text-destructive font-semibold" : "text-muted-foreground"
                )}>
                  {editableCopy.callToAction.length}/60
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-5"
                  onClick={() => handleCopyText("callToAction", editableCopy.callToAction)}
                  title="Copy CTA"
                >
                  {copiedField === "callToAction" ? (
                    <IconCheck aria-hidden="true" className="size-3 text-emerald-700" />
                  ) : (
                    <IconCopy aria-hidden="true" className="text-muted-foreground size-3" />
                  )}
                </Button>
              </div>
            </div>
            <Input
              id="copy-callToAction"
              value={editableCopy.callToAction}
              onChange={(e) => onCopyFieldChange("callToAction", e.target.value)}
              placeholder="e.g. Shop Now, Claim Offer, Discover More..."
              maxLength={60}
              aria-required="true"
              aria-invalid={Boolean(ctaError)}
              aria-describedby={ctaError ? "copy-callToAction-error" : undefined}
              className={cn(
                "text-sm",
                ctaError && "border-destructive focus-visible:ring-destructive"
              )}
            />
            {ctaError && (
              <p
                id="copy-callToAction-error"
                role="alert"
                className="text-destructive flex items-center gap-1 text-xs"
              >
                <IconAlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
                {ctaError}
              </p>
            )}
          </div>

          </div>

          {/* Field 5: Background Generation Prompt (Stability AI Handoff) */}
          <div className="border-brand-blue/30 bg-brand-blue-subtle/40 space-y-2 rounded-lg border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <IconWand
                  aria-hidden="true"
                  className="text-brand-blue-strong size-4 shrink-0"
                />
                <Label htmlFor="copy-backgroundPrompt" className="text-foreground text-xs font-semibold">
                  AI Background Prompt (Stability AI Diffusion) <span className="text-destructive">*</span>
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <span className={cn(
                  "text-[10px]",
                  editableCopy.backgroundPrompt.length > 700 ? "text-destructive font-semibold" : "text-muted-foreground"
                )}>
                  {editableCopy.backgroundPrompt.length}/700
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-5"
                  onClick={() => handleCopyText("backgroundPrompt", editableCopy.backgroundPrompt)}
                  title="Copy background prompt"
                >
                  {copiedField === "backgroundPrompt" ? (
                    <IconCheck aria-hidden="true" className="size-3 text-emerald-700" />
                  ) : (
                    <IconCopy aria-hidden="true" className="text-muted-foreground size-3" />
                  )}
                </Button>
              </div>
            </div>
            <TextareaAutosize
              id="copy-backgroundPrompt"
              value={editableCopy.backgroundPrompt}
              onValueChange={(val) => onCopyFieldChange("backgroundPrompt", val)}
              placeholder="Detailed visual prompt describing the scene, lighting, texture, and aesthetic for background generation..."
              minRows={3}
              maxRows={6}
              maxLength={700}
              aria-required="true"
              aria-invalid={Boolean(bgPromptError)}
              aria-describedby={
                bgPromptError
                  ? "copy-backgroundPrompt-error copy-backgroundPrompt-help"
                  : "copy-backgroundPrompt-help"
              }
              className={cn(
                "bg-card text-sm",
                bgPromptError &&
                  "border-destructive focus-visible:ring-destructive"
              )}
            />
            {bgPromptError && (
              <p
                id="copy-backgroundPrompt-error"
                role="alert"
                className="text-destructive flex items-center gap-1 text-xs"
              >
                <IconAlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
                {bgPromptError}
              </p>
            )}
            <p
              id="copy-backgroundPrompt-help"
              className="text-muted-foreground text-[11px]"
            >
              This prompt will be fed to Stability AI in Step 3 to generate the commercial background image. You can adjust lighting, composition environment, or textures here.
            </p>
          </div>

          {/* Visual Direction & Layout Guidance (Read-Only) */}
          <div className="border-border bg-secondary/50 space-y-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IconInfoCircle aria-hidden="true" className="text-muted-foreground size-4" />
                <p className="text-foreground text-xs font-semibold">
                  AI Creative Guidance & Suggestions
                </p>
              </div>
              <Badge variant="outline" className="text-[10px] font-normal">
                Read-only reference
              </Badge>
            </div>
            {generatedCopy.visualDirection && (
              <div>
                <span className="text-muted-foreground text-[11px] font-medium">Visual Direction: </span>
                <p className="text-foreground/90 mt-0.5 text-xs">{generatedCopy.visualDirection}</p>
              </div>
            )}
            {generatedCopy.suggestedLayout && (
              <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                {generatedCopy.suggestedLayout.textPlacement && (
                  <div>
                    <span className="text-muted-foreground">Text Placement: </span>
                    <span className="text-foreground font-medium capitalize">
                      {generatedCopy.suggestedLayout.textPlacement}
                    </span>
                  </div>
                )}
                {generatedCopy.suggestedLayout.productPlacement && (
                  <div>
                    <span className="text-muted-foreground">Product Placement: </span>
                    <span className="text-foreground font-medium capitalize">
                      {generatedCopy.suggestedLayout.productPlacement}
                    </span>
                  </div>
                )}
                {generatedCopy.suggestedLayout.colorPaletteSuggestion && generatedCopy.suggestedLayout.colorPaletteSuggestion.length > 0 && (
                  <div className="col-span-2 mt-1">
                    <span className="text-muted-foreground">Suggested Palette: </span>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {generatedCopy.suggestedLayout.colorPaletteSuggestion.map((color: string, idx: number) => (
                        <div
                          key={idx}
                          className="border-border bg-card shadow-surface flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px]"
                        >
                          <span
                            className="size-2.5 rounded-full border border-black/10"
                            style={{ backgroundColor: color }}
                          />
                          <span>{color}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Navigation Buttons */}
          <div className="border-border/70 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <Button variant="ghost" size="sm" onClick={onPrevStep}>
              <IconArrowLeft aria-hidden="true" className="mr-1.5 size-3.5" />
              Back to Configuration
            </Button>
            <Button
              size="sm"
              onClick={onNextStep}
              className="h-auto min-h-9 w-full gap-2 whitespace-normal py-1.5 text-center sm:w-auto"
            >
              Continue to Background Generation
              <IconArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
