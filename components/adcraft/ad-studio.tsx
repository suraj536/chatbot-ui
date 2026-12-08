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
import { AdVariationManager } from "./ad-variation-manager"
import {
  AdStudioLeftRail,
  StudioWorkflowStepItem
} from "./ad-studio-left-rail"
import { Button, buttonVariants } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from "@/components/ui/alert-dialog"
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
  IconChevronDown,
  IconChevronUp,
  IconFileText,
  IconPhoto,
  IconPalette,
  IconRefresh,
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
    clearNavigationError,
    reset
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
  const resetTriggerRef = useRef<HTMLButtonElement | null>(null)
  const previousStepRef = useRef<number>(currentStep)
  const prevValidationAnnouncementSeqRef = useRef<number>(0)
  const prevCopyGenerateAttemptSeqRef = useRef<number>(0)
  const pendingResetFocusRef = useRef<boolean>(false)
  const suppressNextResetStepAnnouncementRef = useRef<boolean>(false)
  const pendingRecoveryRef = useRef<{
    owningStep: 1 | 2 | 3 | 4
    fieldKey?: string
    message: string
  } | null>(null)
  const [isResetDialogOpen, setIsResetDialogOpen] = useState<boolean>(false)
  const [isMobilePreviewCollapsed, setIsMobilePreviewCollapsed] =
    useState<boolean>(false)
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
  const artboardContentId = `${stepSectionIdPrefix}-artboard-content`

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
  const blueprintTextPlacement = compositionStyling.textPlacement || "bottom"
  const blueprintProductPlacement =
    compositionStyling.productPlacement || "center"
  const hasBlueprintBackdrop = Boolean(
    activeVariationBackground ||
    (compositionStyling.useSolidBackground &&
      compositionStyling.backgroundColor)
  )
  const previewTextColor =
    compositionStyling.customTextColor ||
    (compositionStyling.textColor === "dark"
      ? "#202633"
      : hasBlueprintBackdrop
        ? "#FFFFFF"
        : undefined)
  const blueprintFramePadding =
    compositionStyling.spacing === "compact"
      ? "p-3"
      : compositionStyling.spacing === "relaxed"
        ? "p-5"
        : "p-4"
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

  const handleConfirmResetStudio = useCallback(() => {
    pendingResetFocusRef.current = true
    suppressNextResetStepAnnouncementRef.current = currentStep !== 1
    clearPendingRecovery()
    setStep1ValidationAttempt(0)
    setStep2ValidationAttempt(0)
    setStep3ValidationAttempt(0)
    setValidationAnnouncementSeq(0)
    setCopyGenerateAttemptSeq(0)
    prevValidationAnnouncementSeqRef.current = 0
    prevCopyGenerateAttemptSeqRef.current = 0
    reset()
    setIsResetDialogOpen(false)
    if (studioScrollRef.current) {
      studioScrollRef.current.scrollTop = 0
    }
    setStepAnnouncement(prev => ({
      text: "Studio workspace reset. Step 1 of 4: Configuration & Assets",
      seq: prev.seq + 1
    }))
    if (currentStep === 1) {
      stepHeadingRef.current?.focus()
    }
  }, [clearPendingRecovery, currentStep, reset])

  const steps: StudioWorkflowStepItem[] = [
    {
      number: 1,
      title: "Configuration & Assets",
      description: "Product details, format & assets",
      icon: IconPalette,
      status: currentStep === 1 ? "current" : "completed",
      isNavigable: true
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
      status:
        currentStep === 2
          ? "current"
          : generatedCopy
            ? "completed"
            : "pending",
      badge: generatedCopy
        ? isCopyStale
          ? "Outdated"
          : generatedCopyMeta?.source === "template"
            ? "Template"
            : "Generated"
        : undefined,
      isNavigable: currentStep === 2 || Boolean(generatedCopy)
    },
    {
      number: 3,
      title: "Background Generation",
      description:
        visualProvider === "cloudflare"
          ? "Cloudflare Workers AI visual rendering"
          : "Stability AI visual rendering",
      icon: IconPhoto,
      status:
        currentStep === 3
          ? "current"
          : selectedBackground
            ? "completed"
            : "pending",
      badge: selectedBackground
        ? isVisualStale
          ? "Outdated"
          : "Generated"
        : undefined,
      isNavigable:
        currentStep === 3 ||
        Boolean(selectedBackground) ||
        Boolean(generatedCopy)
    },
    {
      number: 4,
      title: "Composition & Export",
      description: "Edit copy, layout, styling & export",
      icon: IconLayersIntersect,
      status:
        currentStep === 4
          ? "current"
          : lastExportResult
            ? "completed"
            : "pending",
      badge: lastExportResult
        ? "Exported"
        : currentStep === 4
          ? "Editing"
          : undefined,
      isNavigable:
        currentStep === 4 ||
        Boolean(lastExportResult) ||
        Boolean(selectedBackground)
    }
  ]

  const handleSelectWorkflowStep = useCallback(
    (stepNumber: 1 | 2 | 3 | 4) => {
      clearPendingRecovery()
      const moved = goToStep(stepNumber)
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
    },
    [clearPendingRecovery, currentStep, goToStep]
  )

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

    if (suppressNextResetStepAnnouncementRef.current) {
      suppressNextResetStepAnnouncementRef.current = false
      stepHeadingRef.current?.focus()
      return
    }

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
      className="ad-studio-shell bg-background relative flex size-full min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden p-2.5 sm:p-4 lg:p-4"
    >
      <div
        data-has-dock={currentStep === 4 ? "true" : "false"}
        className="ad-studio-container mx-auto flex w-full max-w-[1440px] flex-col"
      >
        <AlertDialog
          open={isResetDialogOpen}
          onOpenChange={open => {
            setIsResetDialogOpen(open)
            if (open) {
              pendingResetFocusRef.current = false
            }
          }}
        >
          {/* Compact Studio Command Header */}
          <header
            aria-label="Studio workspace header"
            className="border-border bg-card shadow-surface mb-3 flex shrink-0 flex-col justify-between gap-2.5 rounded-xl border px-3.5 py-2 sm:px-4 lg:flex-row lg:items-center"
          >
            <div className="min-w-0">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => router.push(`/${workspaceId}/chat`)}
                  className="text-muted-foreground hover:text-foreground h-7 px-2 text-xs"
                >
                  <IconArrowLeft aria-hidden="true" className="mr-1.5 size-3.5" />
                  Back to Chat
                </Button>
                <span aria-hidden="true" className="text-muted-foreground text-xs">
                  /
                </span>
                <span className="text-muted-foreground max-w-[200px] truncate text-xs font-medium">
                  {selectedWorkspace?.name || "Workspace"}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-foreground text-lg font-bold tracking-tight sm:text-xl">
                  AdCraft Advertisement Studio
                </h1>
                <Badge
                  variant="gold"
                  className="gap-1 px-2 py-0.5 text-[11px] font-medium"
                >
                  <IconSparkles aria-hidden="true" className="size-3" />
                  AI Powered
                </Badge>
              </div>
              <p className="text-muted-foreground mt-0.5 text-xs">
                Create high-converting, export-ready advertisements with AI copy, visual generation, and canvas composition.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="blue" className="text-xs font-medium">
                Format: {currentFormat.label}
              </Badge>
              <Badge variant="outline" className="text-xs capitalize">
                Platform: {config.platform}
              </Badge>
              <AlertDialogTrigger asChild>
                <Button
                  ref={resetTriggerRef}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                >
                  <IconRefresh aria-hidden="true" className="size-3.5" />
                  Reset Studio
                </Button>
              </AlertDialogTrigger>
            </div>
          </header>

          <AlertDialogContent
            onCloseAutoFocus={event => {
              event.preventDefault()
              if (pendingResetFocusRef.current) {
                pendingResetFocusRef.current = false
                stepHeadingRef.current?.focus()
                return
              }
              resetTriggerRef.current?.focus()
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>Reset Studio workspace?</AlertDialogTitle>
              <AlertDialogDescription>
                This will clear your current configuration, uploaded assets, generated copy, background visuals, and variations, and return you to Step 1.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
              <AlertDialogAction
                type="button"
                onClick={handleConfirmResetStudio}
                className={buttonVariants({ variant: "destructive" })}
              >
                Confirm Reset
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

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
            className="border-destructive/40 bg-destructive/10 text-destructive ring-offset-background focus-visible:ring-ring mb-3 flex items-start justify-between gap-3 rounded-lg border p-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <IconAlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{navigationAlertTitle}</p>
                <p className="text-muted-foreground mt-0.5 break-words">{navigationError}</p>
                {recoveryTargetStep !== null && (
                  <div className="mt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleRecoverToOwningStep}
                      className="bg-card text-foreground hover:bg-secondary h-7 px-2.5 text-xs"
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

        {/* Three-Pane Creative Editor Workspace (Left Nav/Assets -> Central Canvas -> Right Properties) */}
        <div className="ad-workspace-layout">
          <AdStudioLeftRail
            steps={steps}
            currentStep={currentStep as 1 | 2 | 3 | 4}
            productImage={productImage}
            logoImage={logoImage}
            generatedBackgrounds={generatedBackgrounds}
            selectedBackground={selectedBackground}
            productImageError={validationErrors.productImage}
            logoImageError={validationErrors.logoImage}
            blockerStep={activeNavigationBlocker?.owningStep ?? null}
            variations={variations}
            activeVariationId={activeVariationId}
            canNavigateToStep4={Boolean(steps[3]?.isNavigable)}
            onSelectStep={handleSelectWorkflowStep}
            onSelectVariation={handleSelectVariation}
            className="ad-left-rail-shell"
          />

          <div className="ad-editor-split">
            {/* Region B: Central Creative Canvas */}
            <main
              aria-label="Creative artboard preview"
              className="ad-canvas-pane ad-canvas-container w-full min-w-0"
            >
              <div className="ad-canvas-sticky space-y-3">
                <Card className="ad-canvas-card border-border bg-card shadow-elevated overflow-hidden">
                  <CardHeader className="border-border/70 border-b px-3.5 py-2.5 sm:px-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="text-base font-semibold tracking-tight">
                            {currentStep === 4
                              ? "Live Canvas Composition"
                              : "Creative Preview Frame"}
                          </CardTitle>
                          <Badge
                            variant={currentStep === 4 ? "blue" : "gold"}
                            className="text-[10px] font-medium"
                          >
                            {currentStep === 4 ? "Live Canvas" : "Layout Blueprint"}
                          </Badge>
                        </div>
                        <CardDescription className="mt-0.5 text-xs">
                          {currentFormat.label} · {currentFormat.width} ×{" "}
                          {currentFormat.height} px · {currentFormat.aspectRatio}
                        </CardDescription>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {currentStep === 4 && (
                          <Badge
                            variant="secondary"
                            className="max-w-[160px] truncate text-[11px]"
                          >
                            {activeVariation.name}
                          </Badge>
                        )}
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {currentFormat.aspectRatio}
                        </Badge>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-expanded={!isMobilePreviewCollapsed}
                          aria-controls={artboardContentId}
                          onClick={() =>
                            setIsMobilePreviewCollapsed(prev => !prev)
                          }
                          className="ad-canvas-toggle h-7 gap-1 px-2 text-xs"
                        >
                          {isMobilePreviewCollapsed ? (
                            <>
                              <IconChevronDown
                                aria-hidden="true"
                                className="size-3.5"
                              />
                              Show preview
                            </>
                          ) : (
                            <>
                              <IconChevronUp
                                aria-hidden="true"
                                className="size-3.5"
                              />
                              Hide preview
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent
                    id={artboardContentId}
                    data-collapsed={isMobilePreviewCollapsed ? "true" : "false"}
                    className="ad-canvas-body p-3"
                  >
                    {currentStep === 4 ? (
                      <AdCanvasPreview
                        compositionInput={compositionInput}
                        compositionInputError={compositionInputError}
                      />
                    ) : (
                      /* Steps 1-3 Draft Layout Blueprint (Distinct from Step 4 Live Canvas) */
                      <div className="space-y-2.5">
                        <div
                          data-testid="studio-blueprint-matte"
                          className="border-border bg-secondary/80 relative flex w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-lg border p-2.5 sm:p-3.5"
                        >
                          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="text-muted-foreground font-medium">
                              Pre-render structural blueprint
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className="bg-card text-[10px] font-normal"
                              >
                                {productImage.dataUrl ? "Asset Bound" : "Asset Slot"}
                              </Badge>
                              <Badge
                                variant="outline"
                                className="bg-card text-[10px] font-normal"
                              >
                                {activeVariationBackground
                                  ? "AI Scene Ready"
                                  : "Backdrop Pending"}
                              </Badge>
                            </div>
                          </div>

                          <div
                            data-testid="studio-blueprint-frame"
                            data-format={config.format}
                            data-compact="false"
                            className={cn(
                              "ad-artboard-frame border-border bg-card shadow-elevated relative flex w-full flex-col overflow-hidden rounded-md border transition-all",
                              config.format === "story"
                                ? "max-w-[250px] sm:max-w-[260px]"
                                : config.format === "portrait"
                                  ? "max-w-[320px]"
                                  : config.format === "landscape"
                                    ? "max-w-[420px]"
                                    : "max-w-[360px]",
                              config.format === "square" && "aspect-square",
                              config.format === "portrait" && "aspect-[4/5]",
                              config.format === "story" && "aspect-[9/16]",
                              config.format === "landscape" && "aspect-[1.91/1]"
                            )}
                            style={
                              compositionStyling.useSolidBackground &&
                                compositionStyling.backgroundColor
                                ? {
                                  backgroundColor:
                                    compositionStyling.backgroundColor
                                }
                                : undefined
                            }
                          >
                            {/* Background indicator or generated AI visual */}
                            {compositionStyling.useSolidBackground &&
                              compositionStyling.backgroundColor ? (
                              <div
                                className="absolute inset-0"
                                style={{
                                  backgroundColor:
                                    compositionStyling.backgroundColor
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
                                <div
                                  className={cn(
                                    "absolute inset-0 backdrop-blur-[1px]",
                                    compositionStyling.textColor === "dark"
                                      ? "bg-card/55"
                                      : "bg-foreground/35"
                                  )}
                                />
                              </>
                            ) : (
                              <div className="from-secondary/50 via-card to-secondary/70 absolute inset-0 bg-gradient-to-b" />
                            )}

                            {/* Top Bar: Logo & Offer Badge */}
                            {(logoImage.dataUrl &&
                              compositionStyling.showLogo !== false) ||
                              (editableBadgeText &&
                                compositionStyling.showBadge !== false) ? (
                              <div className="relative z-10 flex shrink-0 items-start justify-between gap-2 px-3 pt-3">
                                {logoImage.dataUrl &&
                                  compositionStyling.showLogo !== false ? (
                                  <div className="border-border bg-card/90 shadow-surface flex size-8 shrink-0 items-center justify-center rounded border p-1">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={logoImage.dataUrl}
                                      alt="Logo"
                                      className="size-full object-contain"
                                    />
                                  </div>
                                ) : (
                                  <span />
                                )}

                                {editableBadgeText &&
                                  compositionStyling.showBadge !== false && (
                                    <Badge
                                      className="max-w-full shrink truncate text-[10px] font-bold"
                                      style={{
                                        backgroundColor:
                                          compositionStyling.accentColor,
                                        color:
                                          compositionStyling.ctaTextColor ||
                                          "#FFFFFF"
                                      }}
                                    >
                                      {editableBadgeText}
                                    </Badge>
                                  )}
                              </div>
                            ) : null}

                            {/* Product & Copy Blueprint Layout */}
                            <div
                              data-testid="studio-blueprint-content"
                              className={cn(
                                "relative z-10 flex min-h-0 flex-1 overflow-hidden",
                                blueprintFramePadding,
                                isLandscape
                                  ? cn(
                                    "w-full items-center justify-between gap-3",
                                    blueprintTextPlacement === "left"
                                      ? "flex-row-reverse"
                                      : "flex-row"
                                  )
                                  : cn(
                                    "w-full gap-2",
                                    blueprintTextPlacement === "top"
                                      ? "flex-col-reverse justify-between"
                                      : blueprintTextPlacement === "center"
                                        ? "flex-col justify-center"
                                        : "flex-col justify-between"
                                  )
                              )}
                            >
                              <div
                                className={cn(
                                  "flex min-h-0 shrink-0",
                                  blueprintProductPlacement === "floating"
                                    ? "-mt-1 items-start"
                                    : blueprintProductPlacement === "bottom"
                                      ? "items-end"
                                      : "items-center",
                                  !isLandscape &&
                                  (blueprintProductPlacement === "right"
                                    ? "justify-end"
                                    : "justify-center")
                                )}
                              >
                                {productImage.dataUrl &&
                                  compositionStyling.showProduct !== false ? (
                                  <div
                                    className={cn(
                                      "relative overflow-hidden rounded-md",
                                      isLandscape
                                        ? "max-h-20 max-w-28"
                                        : "max-h-32 max-w-44"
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
                                  <div className="flex flex-col items-center text-center">
                                    <div
                                      className={cn(
                                        "border-border bg-secondary flex items-center justify-center rounded-full border",
                                        isLandscape ? "mb-1 size-8" : "mb-1.5 size-11"
                                      )}
                                    >
                                      <IconPhoto
                                        aria-hidden="true"
                                        className={cn(
                                          hasBlueprintBackdrop
                                            ? "text-white/80"
                                            : "text-muted-foreground",
                                          isLandscape ? "size-4" : "size-5"
                                        )}
                                      />
                                    </div>
                                    <p
                                      className={cn(
                                        "font-medium",
                                        hasBlueprintBackdrop &&
                                          compositionStyling.textColor !== "dark"
                                          ? "text-white/90"
                                          : "text-muted-foreground",
                                        isLandscape ? "text-[10px]" : "text-xs"
                                      )}
                                    >
                                      Product Image Placeholder
                                    </p>
                                    {!isLandscape && (
                                      <p
                                        className={cn(
                                          "mt-0.5 text-[10px]",
                                          hasBlueprintBackdrop &&
                                            compositionStyling.textColor !== "dark"
                                            ? "text-white/75"
                                            : "text-muted-foreground"
                                        )}
                                      >
                                        Upload an asset to preview placement
                                      </p>
                                    )}
                                  </div>
                                ) : null}
                              </div>

                              {/* Text & CTA Blueprint Stack */}
                              <div
                                className={cn(
                                  "flex min-w-0 max-w-full flex-col",
                                  isLandscape
                                    ? "flex-1 items-start text-left"
                                    : "w-full items-center text-center"
                                )}
                              >
                                <p
                                  className={cn(
                                    "w-full max-w-full break-words font-semibold leading-snug",
                                    isLandscape
                                      ? "line-clamp-2 text-xs"
                                      : "line-clamp-2 text-xs sm:text-sm"
                                  )}
                                  style={
                                    previewTextColor
                                      ? { color: previewTextColor }
                                      : undefined
                                  }
                                >
                                  {editableCopy.headline ||
                                    config.productName ||
                                    "Product Title"}
                                </p>

                                {((compositionStyling.showDescription !== false &&
                                  editableCopy.description) ||
                                  editableCopy.primaryText) && (
                                    <p
                                      className={cn(
                                        "mt-1 w-full max-w-full break-words",
                                        !previewTextColor && "text-muted-foreground",
                                        isLandscape
                                          ? "line-clamp-2 text-[10px]"
                                          : "line-clamp-2 text-[11px]"
                                      )}
                                      style={
                                        previewTextColor
                                          ? { color: previewTextColor }
                                          : undefined
                                      }
                                    >
                                      {(compositionStyling.showDescription !==
                                        false &&
                                        editableCopy.description) ||
                                        editableCopy.primaryText}
                                    </p>
                                  )}

                                {(editableCopy.callToAction ||
                                  config.callToAction) && (
                                    <div
                                      className={cn(
                                        "shadow-surface max-w-full truncate rounded font-semibold",
                                        isLandscape
                                          ? "mt-1.5 px-2.5 py-0.5 text-[10px]"
                                          : "mt-2 px-3 py-1 text-[11px]"
                                      )}
                                      style={{
                                        backgroundColor:
                                          compositionStyling.accentColor,
                                        color:
                                          compositionStyling.ctaTextColor || "#FFFFFF"
                                      }}
                                    >
                                      {editableCopy.callToAction ||
                                        config.callToAction}
                                    </div>
                                  )}
                              </div>
                            </div>

                            {/* Blueprint Footer Tag */}
                            <div className="relative z-10 flex justify-center pb-2">
                              <div className="border-border bg-card/90 text-muted-foreground shadow-surface flex max-w-[90%] items-center gap-1.5 truncate rounded-full border px-2 py-0.5 text-[10px]">
                                <span className="capitalize">{config.platform}</span>
                                <span aria-hidden="true">•</span>
                                <span className="capitalize">{config.tone}</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        <p className="text-muted-foreground text-center text-[11px]">
                          Draft layout blueprint — final pixel composition renders in Step 4 Live Canvas.
                        </p>
                      </div>
                    )}

                    {/* Preview Metadata */}
                    <div className="border-border bg-secondary/60 ad-canvas-meta-grid mt-2.5 rounded-lg border p-2.5 text-xs">
                      <div className="text-muted-foreground flex items-center justify-between gap-2">
                        <span>Target Resolution</span>
                        <span className="text-foreground font-mono font-medium">
                          {currentFormat.width} × {currentFormat.height} px
                        </span>
                      </div>
                      <div className="text-muted-foreground flex items-center justify-between gap-2">
                        <span>Aspect Ratio</span>
                        <span className="text-foreground font-medium">
                          {currentFormat.aspectRatio}
                        </span>
                      </div>
                      <div className="text-muted-foreground ad-canvas-meta-span-2 flex items-center justify-between gap-2">
                        <span>Recommended Channels</span>
                        <span className="text-foreground min-w-0 flex-1 truncate text-right font-medium">
                          {currentFormat.recommendedFor.join(", ")}
                        </span>
                      </div>
                      {generatedCopy && (
                        <div className="text-muted-foreground ad-canvas-meta-span-2 flex items-center justify-between gap-2">
                          <span>
                            {generatedCopyMeta?.source === "template"
                              ? "Template Copy Status"
                              : "AI Copy Status"}
                          </span>
                          <span
                            className={cn(
                              "font-medium",
                              isCopyStale
                                ? "text-amber-700"
                                : "text-emerald-700"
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
                        <div className="text-muted-foreground ad-canvas-meta-span-2 flex items-center justify-between gap-2">
                          <span>AI Background Status</span>
                          <span
                            className={cn(
                              "font-medium",
                              isVisualStale
                                ? "text-amber-700"
                                : "text-emerald-700"
                            )}
                          >
                            {isVisualStale
                              ? "Outdated (Prompt/Format Changed)"
                              : "Generated & Synced"}
                          </span>
                        </div>
                      )}
                      {variations.length > 1 && (
                        <div className="text-muted-foreground ad-canvas-meta-span-2 flex items-center justify-between gap-2">
                          <span>Variations ({variations.length})</span>
                          <span className="text-foreground min-w-0 flex-1 truncate text-right font-medium">
                            {activeVariation.name}
                          </span>
                        </div>
                      )}
                      {lastExportResult && (
                        <div className="text-muted-foreground ad-canvas-meta-span-2 flex items-center justify-between gap-2">
                          <span>Last Export</span>
                          <span className="text-foreground font-mono font-medium uppercase">
                            {lastExportResult.format} (
                            {lastExportResult.dimensions.width}×
                            {lastExportResult.dimensions.height})
                          </span>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </main>

            {/* Region C: Right Properties & Generation Panel */}
            <section
              aria-labelledby={activeStepHeadingId}
              data-testid="ad-studio-properties-panel"
              className="ad-properties-container ad-properties-pane w-full min-w-0"
            >
              <div className="border-border/70 mb-4 border-b pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-muted-foreground text-[11px] font-semibold uppercase tracking-wider">
                    Properties & Controls
                  </span>
                  <Badge variant="gold" className="h-5 px-2 text-[10px] font-medium">
                    Step {activeStep.number} of {totalSteps}
                  </Badge>
                </div>
                <h2
                  ref={stepHeadingRef}
                  id={activeStepHeadingId}
                  tabIndex={-1}
                  className="ring-offset-background focus-visible:ring-ring mt-1 inline-block scroll-mt-6 rounded-sm text-lg font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                >
                  Step {activeStep.number}: {activeStep.title}
                </h2>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  {activeStep.description}
                </p>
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
                  showInlineVariations={false}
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
          </div>
        </div>

        {/* Region D: Dedicated Bottom Variation Dock (Contextual on Step 4, zero duplicate state) */}
        {currentStep === 4 && (
          <section
            aria-label="Variation workspace"
            data-testid="ad-studio-variation-dock"
            className="ad-dock-container border-border/70 mt-2.5 w-full min-w-0 shrink-0 border-t pt-2.5"
          >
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
              copyGenerationError={step4VariationCopyError}
              onSelectVariation={handleSelectVariation}
              onGeneratePresetVariations={handleGeneratePresetVariations}
              onAddVariation={handleAddVariation}
              onRenameVariation={handleRenameVariation}
              onDeleteVariation={handleDeleteVariation}
              onRestoreVariation={handleRestoreVariation}
              onVariationBackgroundChange={handleVariationBackgroundChange}
              onRegenerateVariationCopyAI={handleStep4RegenerateVariationCopyAI}
              onExportVariation={handleExportAd}
              onExportAllVariations={handleExportAllVariations}
            />
          </section>
        )}
      </div>
    </div>
  )
}
