"use client"

import React, {
  FC,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState
} from "react"
import { useRouter } from "next/navigation"
import { ChatbotUIContext } from "@/context/context"
import {
  AD_FORMATS,
  CopyProvider,
  SupportedCopyModel,
  SupportedGeminiModel
} from "@/types/adcraft"
import {
  useAdStudio,
  validateConfigStep1,
  validateConfigStep3
} from "@/lib/adcraft/use-ad-studio"
import { AdStudioConfigStep } from "./ad-studio-config-step"
import { AdStudioCopyStep } from "./ad-studio-copy-step"
import { AdStudioVisualStep } from "./ad-studio-visual-step"
import { AdStudioComposeStep } from "./ad-studio-compose-step"
import { AdCanvasPreview } from "./ad-canvas-preview"
import { Button } from "@/components/ui/button"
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
  IconFileText,
  IconPhoto,
  IconPalette,
  IconSparkles,
  IconLayersIntersect,
  IconX
} from "@tabler/icons-react"
import { cn } from "@/lib/utils"

export interface AdStudioProps {
  workspaceId: string
  defaultCopyProvider?: CopyProvider
  defaultCopyModel?: SupportedCopyModel
  defaultGeminiModel?: SupportedGeminiModel
}

export const AdStudio: FC<AdStudioProps> = ({
  workspaceId,
  defaultCopyProvider,
  defaultCopyModel,
  defaultGeminiModel
}) => {
  const router = useRouter()
  const { selectedWorkspace } = useContext(ChatbotUIContext)

  const {
    currentStep,
    config,
    productImage,
    logoImage,
    validationErrors,
    navigationError,
    navigationBlocker,
    copyProvider,
    copyModel,
    generatedCopy,
    generatedCopyMeta,
    editableCopy,
    isGeneratingCopy,
    copyGenerationError,
    copyGenerationErrorDetails,
    copyFieldErrors,
    isCopyStale,
    visualProvider,
    visualModel,
    negativePrompt,
    visualSeed,
    generatedBackgrounds,
    selectedBackground,
    isGeneratingVisual,
    visualGenerationError,
    visualFieldErrors,
    isVisualPromptStale,
    isVisualFormatStale,
    isVisualStale,
    staleVisualAcknowledged,
    variations,
    activeVariationId,
    activeVariation,
    activeVariationBackground,
    compositionStyling,
    editableBadgeText,
    compositionInput,
    compositionInputError,
    exportFormat,
    exportQuality,
    isExporting,
    exportError,
    lastExportResult,
    lastBatchExportSummary,
    handleConfigChange,
    handleProductImageSelect,
    handleProductImageRemove,
    handleLogoImageSelect,
    handleLogoImageRemove,
    handleCopyProviderChange,
    handleCopyModelChange,
    handleGenerateCopy,
    handleCopyFieldChange,
    handleSelectHeadlineAlternative,
    handleSelectCopyAlternative,
    handleGenerateVisual,
    handleBackgroundPromptChange,
    handleVisualProviderChange,
    handleVisualModelChange,
    handleNegativePromptChange,
    handleVisualSeedChange,
    handleSelectBackground,
    handleRevertPromptToSelected,
    handleAcknowledgeStaleVisual,
    handleSelectVariation,
    handleGeneratePresetVariations,
    handleAddVariation,
    handleRenameVariation,
    handleDeleteVariation,
    handleRestoreVariation,
    handleVariationBackgroundChange,
    handleRegenerateVariationCopyAI,
    handleCompositionStyleChange,
    handleCompositionStylePatch,
    handleEditableBadgeTextChange,
    handleRestoreCopyFromGenerated,
    handleResetCompositionStyling,
    handleExportFormatChange,
    handleExportQualityChange,
    handleExportAd,
    handleExportAllVariations,
    handleNextStep,
    handlePrevStep,
    goToStep,
    clearNavigationError
  } = useAdStudio(undefined, {
    defaultCopyProvider,
    defaultCopyModel,
    defaultGeminiModel
  })

  const handleStep4RegenerateVariationCopyAI = useCallback(async () => {
    if (isGeneratingCopy) {
      return false
    }
    const ok = await handleRegenerateVariationCopyAI(selectedWorkspace?.id)
    if (!ok) {
      setCopyGenerateAttemptSeq(prev => prev + 1)
    }
    return ok
  }, [handleRegenerateVariationCopyAI, isGeneratingCopy, selectedWorkspace?.id])

  const handleStudioDragBoundary = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      e.stopPropagation()
    },
    []
  )

  const studioScrollRef = useRef<HTMLDivElement | null>(null)
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null)
  const navigationAlertRef = useRef<HTMLDivElement | null>(null)
  const previousStepRef = useRef<number>(currentStep)
  const prevValidationAnnouncementSeqRef = useRef<number>(0)
  const prevCopyGenerateAttemptSeqRef = useRef<number>(0)
  const pendingRecoveryRef = useRef<{
    owningStep: 1 | 2 | 3 | 4
    fieldKey?: string
    message: string
  } | null>(null)
  const [activeRecoveryTarget, setActiveRecoveryTarget] = useState<{
    owningStep: 1 | 2 | 3 | 4
    fieldKey?: string
  } | null>(null)
  const [stepAnnouncement, setStepAnnouncement] = useState<{
    text: string
    seq: number
  }>({ text: "", seq: 0 })
  const [step1ValidationAttempt, setStep1ValidationAttempt] =
    useState<number>(0)
  const [step2ValidationAttempt, setStep2ValidationAttempt] =
    useState<number>(0)
  const [step3ValidationAttempt, setStep3ValidationAttempt] =
    useState<number>(0)
  const [validationAnnouncementSeq, setValidationAnnouncementSeq] =
    useState<number>(0)
  const [copyGenerateAttemptSeq, setCopyGenerateAttemptSeq] =
    useState<number>(0)
  const stepSectionIdPrefix = useId()

  const clearPendingRecovery = useCallback(() => {
    pendingRecoveryRef.current = null
    setActiveRecoveryTarget(null)
  }, [])

  const handleRecoveryFocusFallback = useCallback(() => {
    stepHeadingRef.current?.focus()
    setActiveRecoveryTarget(null)
  }, [])

  const handleRecoveryFocusResolved = useCallback(() => {
    setActiveRecoveryTarget(null)
  }, [])

  const handleStep1Continue = useCallback(() => {
    clearPendingRecovery()
    const moved = handleNextStep()
    if (!moved) {
      setStep1ValidationAttempt(prev => prev + 1)
      setValidationAnnouncementSeq(prev => prev + 1)
    }
    return moved
  }, [clearPendingRecovery, handleNextStep])

  const handleStep2Continue = useCallback(() => {
    clearPendingRecovery()
    const moved = handleNextStep()
    if (!moved) {
      setStep2ValidationAttempt(prev => prev + 1)
      setValidationAnnouncementSeq(prev => prev + 1)
    }
    return moved
  }, [clearPendingRecovery, handleNextStep])

  const handleStep2GenerateCopy = useCallback(
    async (override?: {
      provider?: CopyProvider
      model?: SupportedCopyModel
    }) => {
      if (isGeneratingCopy) {
        return false
      }
      clearPendingRecovery()
      const ok = await handleGenerateCopy(workspaceId, override)
      if (!ok) {
        setCopyGenerateAttemptSeq(prev => prev + 1)
      }
      return ok
    },
    [clearPendingRecovery, handleGenerateCopy, isGeneratingCopy, workspaceId]
  )

  const handleStep3Continue = useCallback(() => {
    clearPendingRecovery()
    const moved = handleNextStep()
    if (!moved) {
      setStep3ValidationAttempt(prev => prev + 1)
      setValidationAnnouncementSeq(prev => prev + 1)
    }
    return moved
  }, [clearPendingRecovery, handleNextStep])

  const handleStep3GenerateVisual = useCallback(async () => {
    clearPendingRecovery()
    const preValidation = validateConfigStep3({
      backgroundPrompt: editableCopy.backgroundPrompt,
      visualProvider,
      visualModel,
      negativePrompt,
      visualSeed
    })
    if (!isGeneratingVisual && !preValidation.valid) {
      clearNavigationError()
    }
    const ok = await handleGenerateVisual(workspaceId)
    if (!ok && !preValidation.valid) {
      setStep3ValidationAttempt(prev => prev + 1)
      setValidationAnnouncementSeq(prev => prev + 1)
    }
    return ok
  }, [
    clearNavigationError,
    clearPendingRecovery,
    editableCopy.backgroundPrompt,
    handleGenerateVisual,
    isGeneratingVisual,
    negativePrompt,
    visualModel,
    visualProvider,
    visualSeed,
    workspaceId
  ])

  const currentFormat = AD_FORMATS[config.format]
  const isLandscape = config.format === "landscape"
  const isLandscapeRightCopy =
    isLandscape && compositionStyling.textPlacement === "right"
  const previewTextColor =
    compositionStyling.customTextColor ||
    (compositionStyling.textColor === "dark" ? "#1A1A1A" : undefined)
  const showNavigationAlert =
    Boolean(navigationError) &&
    !(currentStep === 2 && navigationError === copyGenerationError) &&
    !(currentStep === 3 && navigationError === visualGenerationError)
  const activeNavigationBlocker =
    showNavigationAlert &&
      navigationBlocker &&
      navigationBlocker.message === navigationError
      ? navigationBlocker
      : null
  const recoveryTargetStep =
    activeNavigationBlocker &&
      activeNavigationBlocker.owningStep !== currentStep
      ? activeNavigationBlocker.owningStep
      : null
  const blockerBelongsToAnotherStep = recoveryTargetStep !== null
  const navigationAlertTitle =
    activeNavigationBlocker?.source === "copy-prerequisite" ||
      ((currentStep === 2 || currentStep === 4) &&
        navigationError?.startsWith(
          "Complete required Step 1 configuration before generating ad copy:"
        ))
      ? "Cannot Generate Ad Copy"
      : "Cannot Change Studio Step"
  const step4VariationCopyError =
    copyGenerationError &&
      !(
        (Object.keys(copyFieldErrors).length > 0 &&
          !copyGenerationErrorDetails) ||
        (navigationBlocker?.source === "navigation" &&
          navigationBlocker.message === copyGenerationError)
      )
      ? copyGenerationError
      : null

  const handleRecoverToOwningStep = useCallback(() => {
    if (recoveryTargetStep === null || !activeNavigationBlocker) {
      return
    }
    pendingRecoveryRef.current = {
      owningStep: recoveryTargetStep,
      fieldKey: activeNavigationBlocker.fieldKey,
      message: activeNavigationBlocker.message
    }
    const moved = goToStep(recoveryTargetStep)
    if (!moved) {
      clearPendingRecovery()
      setValidationAnnouncementSeq(prev => prev + 1)
    }
  }, [
    activeNavigationBlocker,
    clearPendingRecovery,
    goToStep,
    recoveryTargetStep
  ])

  const handlePrevStepWithRecoveryClear = useCallback(() => {
    clearPendingRecovery()
    handlePrevStep()
  }, [clearPendingRecovery, handlePrevStep])

  const handleClearNavigationError = useCallback(() => {
    clearPendingRecovery()
    clearNavigationError()
  }, [clearNavigationError, clearPendingRecovery])

  const steps = [
    {
      number: 1,
      title: "Configuration & Assets",
      description: "Product details, format & assets",
      icon: IconPalette,
      status: currentStep === 1 ? "current" : "completed"
    },
    {
      number: 2,
      title: "Ad Copy Generation",
      description:
        copyProvider === "template"
          ? "Deterministic template copy draft (Non-AI)"
          : copyProvider === "gemini"
            ? "Google Gemini backup structured copy"
            : "Cloudflare Workers AI structured copy",
      icon: IconFileText,
      status: currentStep === 2 ? "current" : generatedCopy ? "completed" : "pending",
      badge: generatedCopy
        ? isCopyStale
          ? "Outdated"
          : generatedCopyMeta?.source === "template"
            ? "Template"
            : "Generated"
        : undefined
    },
    {
      number: 3,
      title: "Background Generation",
      description:
        visualProvider === "cloudflare"
          ? "Cloudflare Workers AI visual rendering"
          : "Stability AI visual rendering",
      icon: IconPhoto,
      status: currentStep === 3 ? "current" : selectedBackground ? "completed" : "pending",
      badge: selectedBackground
        ? isVisualStale
          ? "Outdated"
          : "Generated"
        : undefined
    },
    {
      number: 4,
      title: "Composition & Export",
      description: "Edit copy, layout, styling & export",
      icon: IconLayersIntersect,
      status: currentStep === 4 ? "current" : lastExportResult ? "completed" : "pending",
      badge: lastExportResult ? "Exported" : currentStep === 4 ? "Editing" : undefined
    }
  ]

  const activeStep =
    steps.find(step => step.number === currentStep) ?? steps[0]
  const activeStepHeadingId = `${stepSectionIdPrefix}-step-${activeStep.number}-heading`
  const activeStepNumber = activeStep.number
  const activeStepTitle = activeStep.title
  const totalSteps = steps.length

  useEffect(() => {
    if (studioScrollRef.current) {
      studioScrollRef.current.scrollTop = 0
    }

    if (previousStepRef.current === currentStep) {
      return
    }
    previousStepRef.current = currentStep
    const pendingRecovery =
      pendingRecoveryRef.current?.owningStep === currentStep
        ? pendingRecoveryRef.current
        : null
    pendingRecoveryRef.current = null

    if (pendingRecovery) {
      setStep1ValidationAttempt(prev =>
        pendingRecovery.owningStep === 1 ? prev + 1 : 0
      )
      setStep2ValidationAttempt(prev =>
        pendingRecovery.owningStep === 2 ? prev + 1 : 0
      )
      setStep3ValidationAttempt(prev =>
        pendingRecovery.owningStep === 3 ? prev + 1 : 0
      )
      setActiveRecoveryTarget({
        owningStep: pendingRecovery.owningStep,
        fieldKey: pendingRecovery.fieldKey
      })
      setStepAnnouncement(prev => ({
        text: `Step ${activeStepNumber} of ${totalSteps}: ${activeStepTitle}. ${pendingRecovery.message}`,
        seq: prev.seq + 1
      }))
      if (pendingRecovery.owningStep === 4) {
        stepHeadingRef.current?.focus()
        setActiveRecoveryTarget(null)
      }
      return
    }

    setActiveRecoveryTarget(null)
    setStep1ValidationAttempt(0)
    setStep2ValidationAttempt(0)
    setStep3ValidationAttempt(0)

    setStepAnnouncement(prev => ({
      text: `Step ${activeStepNumber} of ${totalSteps}: ${activeStepTitle}`,
      seq: prev.seq + 1
    }))
    stepHeadingRef.current?.focus()
  }, [currentStep, activeStepNumber, activeStepTitle, totalSteps])

  useEffect(() => {
    if (
      validationAnnouncementSeq <= 0 ||
      validationAnnouncementSeq === prevValidationAnnouncementSeqRef.current
    ) {
      return
    }
    prevValidationAnnouncementSeqRef.current = validationAnnouncementSeq

    const hasStep2FieldErrors =
      currentStep === 2 &&
      !blockerBelongsToAnotherStep &&
      Object.keys(copyFieldErrors).length > 0
    const hasStep3FieldErrors =
      currentStep === 3 &&
      !blockerBelongsToAnotherStep &&
      Object.keys(visualFieldErrors).length > 0

    const errorMessage = blockerBelongsToAnotherStep
      ? navigationError
      : currentStep === 3
        ? hasStep3FieldErrors
          ? visualGenerationError
          : navigationError || visualGenerationError
        : currentStep === 2
          ? hasStep2FieldErrors
            ? Object.values(copyFieldErrors)[0] || copyGenerationError
            : navigationError || copyGenerationError
          : navigationError

    if (errorMessage) {
      setStepAnnouncement(prev => ({
        text: `Step ${currentStep} validation error: ${errorMessage}`,
        seq: prev.seq + 1
      }))
    }

    if (blockerBelongsToAnotherStep && showNavigationAlert) {
      navigationAlertRef.current?.focus()
    } else if (
      currentStep === 1 &&
      showNavigationAlert &&
      validateConfigStep1(config).valid
    ) {
      navigationAlertRef.current?.focus()
    } else if (
      currentStep === 2 &&
      !hasStep2FieldErrors &&
      showNavigationAlert &&
      navigationError !== copyGenerationError
    ) {
      navigationAlertRef.current?.focus()
    } else if (
      currentStep === 3 &&
      !hasStep3FieldErrors &&
      showNavigationAlert &&
      navigationError !== visualGenerationError
    ) {
      navigationAlertRef.current?.focus()
    } else if (currentStep === 4 && showNavigationAlert) {
      navigationAlertRef.current?.focus()
    }
  }, [
    blockerBelongsToAnotherStep,
    config,
    copyFieldErrors,
    copyGenerationError,
    currentStep,
    navigationError,
    showNavigationAlert,
    validationAnnouncementSeq,
    visualFieldErrors,
    visualGenerationError
  ])

  useEffect(() => {
    if (
      copyGenerateAttemptSeq <= 0 ||
      copyGenerateAttemptSeq === prevCopyGenerateAttemptSeqRef.current
    ) {
      return
    }
    prevCopyGenerateAttemptSeqRef.current = copyGenerateAttemptSeq

    const isStep1PrerequisiteError =
      (currentStep === 2 || currentStep === 4) &&
      showNavigationAlert &&
      Boolean(navigationError) &&
      !copyGenerationError &&
      Object.keys(copyFieldErrors).length === 0 &&
      Object.keys(validationErrors).length > 0

    if (!isStep1PrerequisiteError) {
      return
    }

    setStepAnnouncement(prev => ({
      text: `Step ${currentStep} validation error: ${navigationError}`,
      seq: prev.seq + 1
    }))
    try {
      navigationAlertRef.current?.focus({ preventScroll: true })
    } catch {
      navigationAlertRef.current?.focus()
    }
  }, [
    copyFieldErrors,
    copyGenerateAttemptSeq,
    copyGenerationError,
    currentStep,
    navigationError,
    showNavigationAlert,
    validationErrors
  ])

  return (
    <div
      ref={studioScrollRef}
      data-testid="ad-studio-scroll-container"
      onDragEnter={handleStudioDragBoundary}
      onDragOver={handleStudioDragBoundary}
      onDragLeave={handleStudioDragBoundary}
      onDrop={handleStudioDragBoundary}
      className="relative flex size-full min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden p-4 sm:p-6 lg:p-8"
    >
      {/* Studio Header */}
      <div className="mb-6 flex flex-col justify-between gap-4 border-b pb-5 md:flex-row md:items-center">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push(`/${workspaceId}/chat`)}
              className="text-muted-foreground hover:text-foreground h-8 px-2 text-xs"
            >
              <IconArrowLeft className="mr-1.5 size-3.5" />
              Back to Chat
            </Button>
            <span className="text-muted-foreground text-xs">•</span>
            <span className="text-muted-foreground text-xs">
              {selectedWorkspace?.name || "Workspace"}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              AdCraft Advertisement Studio
            </h1>
            <Badge variant="secondary" className="gap-1 px-2 py-0.5 text-xs font-medium">
              <IconSparkles className="size-3 text-amber-500" />
              AI Powered
            </Badge>
          </div>
          <p className="text-muted-foreground mt-1 text-sm">
            Create high-converting, export-ready advertisements with multi-model AI copy, visual generation, and canvas composition.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs">
            Format: {currentFormat.label}
          </Badge>
          <Badge variant="outline" className="text-xs capitalize">
            Platform: {config.platform}
          </Badge>
        </div>
      </div>

      {/* Stepper Header */}
      <nav aria-label="Advertisement Studio progress" className="mb-8">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(step => {
            const Icon = step.icon
            const isCurrent = step.status === "current"
            const isCompleted = step.status === "completed"
            const isNavigable =
              step.number === 1 ||
              isCompleted ||
              (step.number === 3 && Boolean(generatedCopy)) ||
              (step.number === 4 && Boolean(selectedBackground))

            return (
              <button
                key={step.number}
                type="button"
                disabled={!isNavigable}
                aria-current={isCurrent ? "step" : undefined}
                onClick={() => {
                  if (isNavigable) {
                    clearPendingRecovery()
                    const moved = goToStep(step.number)
                    if (!moved) {
                      if (currentStep === 1) {
                        setStep1ValidationAttempt(prev => prev + 1)
                      } else if (currentStep === 2) {
                        setStep2ValidationAttempt(prev => prev + 1)
                      } else if (currentStep === 3) {
                        setStep3ValidationAttempt(prev => prev + 1)
                      }
                      setValidationAnnouncementSeq(prev => prev + 1)
                    }
                  }
                }}
                className={cn(
                  "focus-visible:ring-ring focus-visible:ring-offset-background relative flex items-center gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70",
                  isCurrent && "border-primary bg-primary/5 shadow-sm",
                  isCompleted && "border-border bg-muted/20 hover:border-primary/40 cursor-pointer",
                  !isCurrent &&
                  !isCompleted &&
                  isNavigable &&
                  "border-border/60 bg-muted/10 hover:border-primary/40 cursor-pointer",
                  !isCurrent &&
                  !isCompleted &&
                  !isNavigable &&
                  "border-border/60 bg-muted/10"
                )}
              >
                <div
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                    isCurrent && "bg-primary text-primary-foreground",
                    isCompleted && "bg-primary/20 text-primary",
                    !isCurrent && !isCompleted && "bg-muted text-muted-foreground"
                  )}
                >
                  {isCompleted ? <IconCheck className="size-4" /> : <Icon className="size-4" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-xs font-semibold leading-none">
                      <span className="sr-only">Step {step.number}: </span>
                      {step.title}
                    </p>
                    {step.badge && (
                      <Badge variant="secondary" className="h-4 px-1 text-[10px] font-normal">
                        {step.badge}
                      </Badge>
                    )}
                  </div>
                  <p className="text-muted-foreground mt-1 truncate text-[11px]">
                    {step.description}
                  </p>
                </div>
              </button>
            )
          })}
        </div>
      </nav>

      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="ad-studio-step-announcement"
        className="sr-only"
      >
        {stepAnnouncement.text ? (
          <span key={stepAnnouncement.seq}>{stepAnnouncement.text}</span>
        ) : null}
      </div>

      {showNavigationAlert && (
        <div
          ref={navigationAlertRef}
          role="alert"
          tabIndex={-1}
          className="border-destructive/40 bg-destructive/10 text-destructive ring-offset-background focus-visible:ring-ring mb-6 flex items-start justify-between gap-3 rounded-lg border p-3.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
        >
          <div className="flex items-start gap-2.5">
            <IconAlertCircle
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            <div>
              <p className="font-semibold">{navigationAlertTitle}</p>
              <p className="text-muted-foreground mt-0.5">{navigationError}</p>
              {recoveryTargetStep !== null && (
                <div className="mt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleRecoverToOwningStep}
                    className="bg-background text-foreground hover:bg-muted h-7 px-2.5 text-xs"
                  >
                    Go to Step {recoveryTargetStep} to fix
                  </Button>
                </div>
              )}
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleClearNavigationError}
            aria-label="Dismiss navigation error"
            className="text-destructive hover:bg-destructive/15 size-6 shrink-0"
          >
            <IconX aria-hidden="true" className="size-3.5" />
          </Button>
        </div>
      )}

      {/* Main Studio Two-Column Grid */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Column: Active Step Content (7 cols) */}
        <section
          aria-labelledby={activeStepHeadingId}
          className="min-w-0 lg:col-span-7"
        >
          <div className="mb-4">
            <h2
              ref={stepHeadingRef}
              id={activeStepHeadingId}
              tabIndex={-1}
              className="ring-offset-background focus-visible:ring-ring inline-block scroll-mt-6 rounded-sm text-lg font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            >
              Step {activeStep.number}: {activeStep.title}
            </h2>
          </div>
          {currentStep === 1 && (
            <AdStudioConfigStep
              config={config}
              productImage={productImage}
              logoImage={logoImage}
              validationErrors={validationErrors}
              validationAttemptCount={
                blockerBelongsToAnotherStep ? 0 : step1ValidationAttempt
              }
              recoveryFieldKey={
                activeRecoveryTarget?.owningStep === 1
                  ? activeRecoveryTarget.fieldKey ?? null
                  : undefined
              }
              onValidationFocusFallback={
                activeRecoveryTarget?.owningStep === 1
                  ? handleRecoveryFocusFallback
                  : undefined
              }
              onValidationFocusResolved={
                activeRecoveryTarget?.owningStep === 1
                  ? handleRecoveryFocusResolved
                  : undefined
              }
              onConfigChange={handleConfigChange}
              onProductImageSelect={handleProductImageSelect}
              onProductImageRemove={handleProductImageRemove}
              onLogoImageSelect={handleLogoImageSelect}
              onLogoImageRemove={handleLogoImageRemove}
              onContinue={handleStep1Continue}
            />
          )}

          {currentStep === 2 && (
            <AdStudioCopyStep
              workspaceId={workspaceId}
              config={config}
              copyProvider={copyProvider}
              copyModel={copyModel}
              generatedCopy={generatedCopy}
              generatedCopyMeta={generatedCopyMeta}
              editableCopy={editableCopy}
              isGeneratingCopy={isGeneratingCopy}
              copyGenerationError={copyGenerationError}
              copyGenerationErrorDetails={copyGenerationErrorDetails}
              copyFieldErrors={copyFieldErrors}
              validationAttemptCount={
                blockerBelongsToAnotherStep ? 0 : step2ValidationAttempt
              }
              recoveryFieldKey={
                activeRecoveryTarget?.owningStep === 2
                  ? activeRecoveryTarget.fieldKey ?? null
                  : undefined
              }
              onValidationFocusFallback={
                activeRecoveryTarget?.owningStep === 2
                  ? handleRecoveryFocusFallback
                  : undefined
              }
              onValidationFocusResolved={
                activeRecoveryTarget?.owningStep === 2
                  ? handleRecoveryFocusResolved
                  : undefined
              }
              isCopyStale={isCopyStale}
              onCopyProviderChange={handleCopyProviderChange}
              onCopyModelChange={handleCopyModelChange}
              onCopyFieldChange={handleCopyFieldChange}
              onSelectHeadlineAlternative={handleSelectHeadlineAlternative}
              onSelectCopyAlternative={handleSelectCopyAlternative}
              onGenerateCopy={handleStep2GenerateCopy}
              onPrevStep={handlePrevStepWithRecoveryClear}
              onNextStep={handleStep2Continue}
            />
          )}

          {currentStep === 3 && (
            <AdStudioVisualStep
              workspaceId={workspaceId}
              config={config}
              backgroundPrompt={editableCopy.backgroundPrompt}
              visualProvider={visualProvider}
              visualModel={visualModel}
              negativePrompt={negativePrompt}
              visualSeed={visualSeed}
              generatedBackgrounds={generatedBackgrounds}
              selectedBackground={selectedBackground}
              isGeneratingVisual={isGeneratingVisual}
              visualGenerationError={visualGenerationError}
              visualFieldErrors={visualFieldErrors}
              validationAttemptCount={
                blockerBelongsToAnotherStep ? 0 : step3ValidationAttempt
              }
              recoveryFieldKey={
                activeRecoveryTarget?.owningStep === 3
                  ? activeRecoveryTarget.fieldKey ?? null
                  : undefined
              }
              onValidationFocusFallback={
                activeRecoveryTarget?.owningStep === 3
                  ? handleRecoveryFocusFallback
                  : undefined
              }
              onValidationFocusResolved={
                activeRecoveryTarget?.owningStep === 3
                  ? handleRecoveryFocusResolved
                  : undefined
              }
              isVisualPromptStale={isVisualPromptStale}
              isVisualFormatStale={isVisualFormatStale}
              isVisualStale={isVisualStale}
              staleVisualAcknowledged={staleVisualAcknowledged}
              onBackgroundPromptChange={handleBackgroundPromptChange}
              onVisualProviderChange={handleVisualProviderChange}
              onVisualModelChange={handleVisualModelChange}
              onNegativePromptChange={handleNegativePromptChange}
              onVisualSeedChange={handleVisualSeedChange}
              onGenerateVisual={handleStep3GenerateVisual}
              onSelectBackground={handleSelectBackground}
              onRevertPromptToSelected={handleRevertPromptToSelected}
              onAcknowledgeStaleVisual={handleAcknowledgeStaleVisual}
              onPrevStep={handlePrevStepWithRecoveryClear}
              onNextStep={handleStep3Continue}
            />
          )}

          {currentStep === 4 && (
            <AdStudioComposeStep
              config={config}
              generatedCopy={generatedCopy}
              editableCopy={editableCopy}
              editableBadgeText={editableBadgeText}
              productImage={productImage}
              logoImage={logoImage}
              compositionStyling={compositionStyling}
              compositionInput={compositionInput}
              compositionInputError={compositionInputError}
              exportFormat={exportFormat}
              exportQuality={exportQuality}
              isExporting={isExporting}
              exportError={exportError}
              lastExportResult={lastExportResult}
              showInlinePreview={false}
              variations={variations}
              activeVariationId={activeVariationId}
              activeVariationName={activeVariation.name}
              generatedBackgrounds={generatedBackgrounds}
              selectedBackground={selectedBackground}
              lastBatchExportSummary={lastBatchExportSummary}
              copyProvider={copyProvider}
              copyModel={copyModel}
              isGeneratingCopy={isGeneratingCopy}
              copyGenerationError={step4VariationCopyError}
              onCopyFieldChange={handleCopyFieldChange}
              onSelectHeadlineAlternative={handleSelectHeadlineAlternative}
              onSelectCopyAlternative={handleSelectCopyAlternative}
              onEditableBadgeTextChange={handleEditableBadgeTextChange}
              onStyleChange={handleCompositionStyleChange}
              onStylePatch={handleCompositionStylePatch}
              productImageError={validationErrors.productImage}
              onProductImageSelect={handleProductImageSelect}
              onProductImageRemove={handleProductImageRemove}
              onRestoreCopyFromGenerated={handleRestoreCopyFromGenerated}
              onResetCompositionStyling={handleResetCompositionStyling}
              onExportFormatChange={handleExportFormatChange}
              onExportQualityChange={handleExportQualityChange}
              onExportAd={handleExportAd}
              onSelectVariation={handleSelectVariation}
              onGeneratePresetVariations={handleGeneratePresetVariations}
              onAddVariation={handleAddVariation}
              onRenameVariation={handleRenameVariation}
              onDeleteVariation={handleDeleteVariation}
              onRestoreVariation={handleRestoreVariation}
              onVariationBackgroundChange={handleVariationBackgroundChange}
              onRegenerateVariationCopyAI={handleStep4RegenerateVariationCopyAI}
              onExportAllVariations={handleExportAllVariations}
              onPrevStep={handlePrevStepWithRecoveryClear}
            />
          )}
        </section>

        {/* Right Column: Live Creative Frame Preview (5 cols) */}
        <div className="min-w-0 lg:col-span-5">
          <div className="sticky top-6 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base font-semibold">
                    {currentStep === 4
                      ? "Live Canvas Composition"
                      : "Creative Preview Frame"}
                  </CardTitle>
                  <div className="flex items-center gap-1.5">
                    {currentStep === 4 && (
                      <Badge variant="secondary" className="max-w-[140px] truncate text-[11px]">
                        {activeVariation.name}
                      </Badge>
                    )}
                    <Badge variant="outline" className="text-xs">
                      {currentFormat.aspectRatio}
                    </Badge>
                  </div>
                </div>
                <CardDescription className="text-xs">
                  {currentFormat.label} — {currentFormat.width} × {currentFormat.height} px
                </CardDescription>
              </CardHeader>
              <CardContent>
                {currentStep === 4 ? (
                  <AdCanvasPreview
                    compositionInput={compositionInput}
                    compositionInputError={compositionInputError}
                  />
                ) : (
                  /* Visual Canvas Mockup Frame (Steps 1-3) */
                  <div className="bg-muted/40 relative flex w-full items-center justify-center overflow-hidden rounded-lg border-2 border-dashed p-4">
                    <div
                      className={cn(
                        "bg-background relative flex w-full max-w-[340px] flex-col items-center justify-center overflow-hidden rounded-md border shadow-sm transition-all",
                        config.format === "square" && "aspect-square",
                        config.format === "portrait" && "aspect-[4/5]",
                        config.format === "story" && "aspect-[9/16]",
                        config.format === "landscape" && "aspect-[1.91/1]"
                      )}
                      style={
                        compositionStyling.useSolidBackground &&
                          compositionStyling.backgroundColor
                          ? { backgroundColor: compositionStyling.backgroundColor }
                          : undefined
                      }
                    >
                      {/* Background indicator or generated AI visual */}
                      {compositionStyling.useSolidBackground &&
                        compositionStyling.backgroundColor ? (
                        <div
                          className="absolute inset-0"
                          style={{
                            backgroundColor: compositionStyling.backgroundColor
                          }}
                        />
                      ) : activeVariationBackground ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={activeVariationBackground.visual.dataUrl}
                            alt="Generated ad background preview"
                            className="absolute inset-0 size-full object-cover"
                          />
                          <div className="bg-background/60 absolute inset-0 backdrop-blur-[1px]" />
                        </>
                      ) : (
                        <div className="from-muted/20 via-background to-muted/40 absolute inset-0 bg-gradient-to-b" />
                      )}

                      {/* Logo thumbnail in corner if present */}
                      {logoImage.dataUrl && compositionStyling.showLogo !== false && (
                        <div className="bg-background/80 shadow-xs backdrop-blur-xs absolute left-3 top-3 z-10 flex size-9 items-center justify-center rounded border p-1">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={logoImage.dataUrl}
                            alt="Logo"
                            className="size-full object-contain"
                          />
                        </div>
                      )}

                      {/* Offer / Promotional badge if present */}
                      {editableBadgeText && compositionStyling.showBadge !== false && (
                        <div className="absolute right-3 top-3 z-10">
                          <Badge
                            className="text-[10px] font-bold"
                            style={{
                              backgroundColor: compositionStyling.accentColor,
                              color: compositionStyling.ctaTextColor || "#FFFFFF"
                            }}
                          >
                            {editableBadgeText}
                          </Badge>
                        </div>
                      )}

                      {/* Product Image or Placeholder & Text Container */}
                      <div
                        className={cn(
                          "z-1 relative flex items-center justify-center text-center",
                          isLandscape
                            ? isLandscapeRightCopy
                              ? "w-full flex-row-reverse justify-around gap-3 px-4 py-3"
                              : "w-full flex-row justify-around gap-3 px-4 py-3"
                            : "flex-col p-4"
                        )}
                      >
                        {productImage.dataUrl && compositionStyling.showProduct !== false ? (
                          <div
                            className={cn(
                              "relative shrink-0 overflow-hidden rounded-md",
                              isLandscape ? "max-h-20 max-w-28" : "max-h-36 max-w-44"
                            )}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={productImage.dataUrl}
                              alt="Product"
                              className="size-full object-contain drop-shadow-md"
                            />
                          </div>
                        ) : !productImage.dataUrl ? (
                          <div className="flex shrink-0 flex-col items-center">
                            <div
                              className={cn(
                                "bg-muted/60 flex items-center justify-center rounded-full",
                                isLandscape ? "mb-1 size-8" : "mb-2 size-12"
                              )}
                            >
                              <IconPhoto
                                className={cn(
                                  "text-muted-foreground/60",
                                  isLandscape ? "size-4" : "size-6"
                                )}
                              />
                            </div>
                            <p
                              className={cn(
                                "text-muted-foreground font-medium",
                                isLandscape ? "text-[10px]" : "text-xs"
                              )}
                            >
                              Product Image Placeholder
                            </p>
                            {!isLandscape && (
                              <p className="text-muted-foreground/75 mt-0.5 text-[10px]">
                                Upload an asset to preview placement
                              </p>
                            )}
                          </div>
                        ) : null}

                        {/* Text & Badges Stack */}
                        <div
                          className={cn(
                            "flex flex-col",
                            isLandscape
                              ? "min-w-0 flex-1 items-start text-left"
                              : "items-center"
                          )}
                        >
                          {/* Product Name / Generated Headline Display */}
                          <p
                            className={cn(
                              "font-semibold",
                              isLandscape
                                ? "line-clamp-1 max-w-[140px] text-xs"
                                : "mt-3 line-clamp-2 max-w-[220px] text-xs"
                            )}
                            style={previewTextColor ? { color: previewTextColor } : undefined}
                          >
                            {editableCopy.headline || config.productName || "Product Title"}
                          </p>

                          {/* Description / Primary Text Snippet if present */}
                          {((compositionStyling.showDescription !== false && editableCopy.description) ||
                            editableCopy.primaryText) && (
                              <p
                                className={cn(
                                  "text-muted-foreground line-clamp-2",
                                  isLandscape
                                    ? "mt-0.5 max-w-[140px] text-[9px]"
                                    : "mt-1 max-w-[220px] text-[10px]"
                                )}
                                style={previewTextColor ? { color: previewTextColor } : undefined}
                              >
                                {(compositionStyling.showDescription !== false &&
                                  editableCopy.description) ||
                                  editableCopy.primaryText}
                              </p>
                            )}

                          {/* Call to action mockup */}
                          {(editableCopy.callToAction || config.callToAction) && (
                            <div
                              className={cn(
                                "shadow-xs rounded font-semibold",
                                isLandscape
                                  ? "mt-1 px-2 py-0.5 text-[9px]"
                                  : "mt-2 px-2.5 py-1 text-[10px]"
                              )}
                              style={{
                                backgroundColor: compositionStyling.accentColor,
                                color: compositionStyling.ctaTextColor || "#FFFFFF"
                              }}
                            >
                              {editableCopy.callToAction || config.callToAction}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Platform & Tone Watermark */}
                      <div className="bg-background/80 text-muted-foreground backdrop-blur-xs absolute bottom-2 flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[9px]">
                        <span className="capitalize">{config.platform}</span>
                        <span>•</span>
                        <span className="capitalize">{config.tone}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Preview Metadata */}
                <div className="bg-muted/20 mt-4 rounded-md border p-3 text-xs">
                  <div className="text-muted-foreground flex items-center justify-between">
                    <span>Target Resolution</span>
                    <span className="text-foreground font-mono font-medium">
                      {currentFormat.width} × {currentFormat.height} px
                    </span>
                  </div>
                  <div className="text-muted-foreground mt-1.5 flex items-center justify-between">
                    <span>Aspect Ratio</span>
                    <span className="text-foreground font-medium">
                      {currentFormat.aspectRatio}
                    </span>
                  </div>
                  <div className="text-muted-foreground mt-1.5 flex items-center justify-between">
                    <span>Recommended Channels</span>
                    <span className="text-foreground font-medium">
                      {currentFormat.recommendedFor.join(", ")}
                    </span>
                  </div>
                  {generatedCopy && (
                    <div className="text-muted-foreground mt-1.5 flex items-center justify-between">
                      <span>
                        {generatedCopyMeta?.source === "template"
                          ? "Template Copy Status"
                          : "AI Copy Status"}
                      </span>
                      <span
                        className={cn(
                          "font-medium",
                          isCopyStale ? "text-amber-500" : "text-green-500"
                        )}
                      >
                        {isCopyStale
                          ? "Outdated (Step 1 Modified)"
                          : generatedCopyMeta?.source === "template"
                            ? "Template Draft (Non-AI)"
                            : "Generated & Synced"}
                      </span>
                    </div>
                  )}
                  {selectedBackground && (
                    <div className="text-muted-foreground mt-1.5 flex items-center justify-between">
                      <span>AI Background Status</span>
                      <span
                        className={cn(
                          "font-medium",
                          isVisualStale ? "text-amber-500" : "text-green-500"
                        )}
                      >
                        {isVisualStale
                          ? "Outdated (Prompt/Format Changed)"
                          : "Generated & Synced"}
                      </span>
                    </div>
                  )}
                  {variations.length > 1 && (
                    <div className="text-muted-foreground mt-1.5 flex items-center justify-between">
                      <span>Variations ({variations.length})</span>
                      <span className="text-foreground max-w-[180px] truncate font-medium">
                        {activeVariation.name}
                      </span>
                    </div>
                  )}
                  {lastExportResult && (
                    <div className="text-muted-foreground mt-1.5 flex items-center justify-between">
                      <span>Last Export</span>
                      <span className="text-foreground font-mono font-medium uppercase">
                        {lastExportResult.format} ({lastExportResult.dimensions.width}×{lastExportResult.dimensions.height})
                      </span>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}
