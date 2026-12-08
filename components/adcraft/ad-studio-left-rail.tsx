"use client"

import React, { FC, useId, useState } from "react"
import { AdStudioAsset, GeneratedBackgroundItem } from "@/lib/adcraft/use-ad-studio"
import { AdVariation, MAX_AD_VARIATIONS } from "@/types/adcraft"
import { Badge, BadgeProps } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle
} from "@/components/ui/card"
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconLayoutGrid,
  IconLock,
  IconPhoto
} from "@tabler/icons-react"
import { cn } from "@/lib/utils"

export interface StudioWorkflowStepItem {
  number: 1 | 2 | 3 | 4
  title: string
  description: string
  icon: React.ComponentType<{
    className?: string
    "aria-hidden"?: boolean | "true" | "false"
  }>
  status: "current" | "completed" | "pending"
  badge?: string
  isNavigable: boolean
}

export interface AdStudioLeftRailProps {
  steps: StudioWorkflowStepItem[]
  currentStep: 1 | 2 | 3 | 4
  productImage: AdStudioAsset
  logoImage: AdStudioAsset
  generatedBackgrounds: GeneratedBackgroundItem[]
  selectedBackground?: GeneratedBackgroundItem | null
  productImageError?: string | null
  logoImageError?: string | null
  blockerStep?: 1 | 2 | 3 | 4 | null
  variations: AdVariation[]
  activeVariationId: string
  canNavigateToStep4: boolean
  onSelectStep: (step: 1 | 2 | 3 | 4) => void
  onSelectVariation: (variationId: string) => void
  className?: string
}

interface ProjectAssetRowItem {
  key: "product" | "logo" | "backgrounds"
  label: string
  statusLabel: string
  statusVariant: NonNullable<BadgeProps["variant"]>
  detailText: string
  imageUrl: string | null
  imageAlt: string
  imageFit: "contain" | "cover"
  title?: string
  ariaLabel: string
  isNavigable: boolean
  isLocked?: boolean
  hasError?: boolean
  onSelect: () => void
}

function resolveStepDisplayState(
  step: StudioWorkflowStepItem,
  blockerStep?: 1 | 2 | 3 | 4 | null
): {
  isCurrent: boolean
  isCompleted: boolean
  isBlocked: boolean
  isOutdated: boolean
  badgeLabel: string
  badgeVariant: NonNullable<BadgeProps["variant"]>
} {
  const isCurrent = step.status === "current"
  const isCompleted = step.status === "completed"
  const isBlocked = blockerStep === step.number
  const isOutdated = step.badge === "Outdated"

  if (isBlocked) {
    return {
      isCurrent,
      isCompleted,
      isBlocked,
      isOutdated,
      badgeLabel: "Fix needed",
      badgeVariant: "destructive"
    }
  }

  if (step.badge) {
    return {
      isCurrent,
      isCompleted,
      isBlocked,
      isOutdated,
      badgeLabel: step.badge,
      badgeVariant: isOutdated ? "gold" : isCompleted ? "blue" : "gold"
    }
  }

  if (!step.isNavigable) {
    return {
      isCurrent,
      isCompleted,
      isBlocked,
      isOutdated,
      badgeLabel: "Locked",
      badgeVariant: "outline"
    }
  }

  if (isCurrent) {
    return {
      isCurrent,
      isCompleted,
      isBlocked,
      isOutdated,
      badgeLabel: "Current",
      badgeVariant: "gold"
    }
  }

  if (isCompleted) {
    return {
      isCurrent,
      isCompleted,
      isBlocked,
      isOutdated,
      badgeLabel: "Done",
      badgeVariant: "blue"
    }
  }

  return {
    isCurrent,
    isCompleted,
    isBlocked,
    isOutdated,
    badgeLabel: "Ready",
    badgeVariant: "secondary"
  }
}

function formatUploadedAssetDetail(asset: AdStudioAsset): string {
  const dimensions =
    asset.width && asset.height ? `${asset.width}×${asset.height}` : "Uploaded"
  const alphaSuffix =
    typeof asset.hasAlpha === "boolean"
      ? asset.hasAlpha
        ? " · Alpha"
        : " · Solid"
      : ""
  return `${dimensions}${alphaSuffix}`
}

function buildProjectAssetItems(params: {
  productImage: AdStudioAsset
  logoImage: AdStudioAsset
  generatedBackgrounds: GeneratedBackgroundItem[]
  selectedBackground?: GeneratedBackgroundItem | null
  productImageError?: string | null
  logoImageError?: string | null
  canNavigateToStep1: boolean
  canNavigateToStep3: boolean
  onSelectStep: (step: 1 | 2 | 3 | 4) => void
}): ProjectAssetRowItem[] {
  const {
    productImage,
    logoImage,
    generatedBackgrounds,
    selectedBackground,
    productImageError,
    logoImageError,
    canNavigateToStep1,
    canNavigateToStep3,
    onSelectStep
  } = params

  const activeBackground = selectedBackground ?? generatedBackgrounds[0] ?? null
  const backgroundDetail = activeBackground
    ? `${
        activeBackground.width && activeBackground.height
          ? `${activeBackground.width}×${activeBackground.height}`
          : "Selected"
      }${activeBackground.aspectRatio ? ` · ${activeBackground.aspectRatio}` : ""}`
    : canNavigateToStep3
      ? "Create scene in Step 3"
      : "Unlock in Step 3"

  return [
    {
      key: "product",
      label: "Product Cutout",
      statusLabel: productImageError
        ? "Error"
        : productImage.dataUrl
          ? "Ready"
          : "Optional",
      statusVariant: productImageError
        ? "destructive"
        : productImage.dataUrl
          ? "blue"
          : "outline",
      detailText: productImageError
        ? "Invalid image — replace in Step 1"
        : productImage.dataUrl
          ? formatUploadedAssetDetail(productImage)
          : "Add cutout in Step 1",
      imageUrl: productImage.dataUrl,
      imageAlt: "Product asset thumbnail",
      imageFit: "contain",
      title: productImage.name || undefined,
      ariaLabel: "Inspect product asset in Step 1",
      isNavigable: canNavigateToStep1,
      hasError: Boolean(productImageError),
      onSelect: () => onSelectStep(1)
    },
    {
      key: "logo",
      label: "Brand Logo",
      statusLabel: logoImageError
        ? "Error"
        : logoImage.dataUrl
          ? "Ready"
          : "Optional",
      statusVariant: logoImageError
        ? "destructive"
        : logoImage.dataUrl
          ? "blue"
          : "outline",
      detailText: logoImageError
        ? "Invalid image — replace in Step 1"
        : logoImage.dataUrl
          ? formatUploadedAssetDetail(logoImage)
          : "Add logo in Step 1",
      imageUrl: logoImage.dataUrl,
      imageAlt: "Brand logo thumbnail",
      imageFit: "contain",
      title: logoImage.name || undefined,
      ariaLabel: "Inspect brand logo in Step 1",
      isNavigable: canNavigateToStep1,
      hasError: Boolean(logoImageError),
      onSelect: () => onSelectStep(1)
    },
    {
      key: "backgrounds",
      label: "Backgrounds",
      statusLabel: activeBackground
        ? `${generatedBackgrounds.length} ready`
        : canNavigateToStep3
          ? "Empty"
          : "Locked",
      statusVariant: activeBackground ? "blue" : "outline",
      detailText: backgroundDetail,
      imageUrl: activeBackground?.visual?.dataUrl ?? null,
      imageAlt: "Selected background thumbnail",
      imageFit: "cover",
      title: activeBackground?.promptUsed || undefined,
      ariaLabel: "Inspect generated backgrounds in Step 3",
      isNavigable: canNavigateToStep3,
      isLocked: !canNavigateToStep3 && !activeBackground,
      onSelect: () => onSelectStep(3)
    }
  ]
}

/**
 * Left Navigation & Assets Rail for AdCraft Studio.
 * Owns primary Step 1-4 workflow navigation, read-only project asset summaries,
 * and quick variation status/navigation synced with AdStudio state.
 */
export const AdStudioLeftRail: FC<AdStudioLeftRailProps> = ({
  steps,
  currentStep,
  productImage,
  logoImage,
  generatedBackgrounds,
  selectedBackground = null,
  productImageError = null,
  logoImageError = null,
  blockerStep = null,
  variations,
  activeVariationId,
  canNavigateToStep4,
  onSelectStep,
  onSelectVariation,
  className
}) => {
  const [isMobileExpanded, setIsMobileExpanded] = useState(true)
  const [failedThumbnails, setFailedThumbnails] = useState<
    Record<string, string>
  >({})
  const railContentId = useId()
  const activeStep = steps.find(step => step.number === currentStep) ?? steps[0]
  const canNavigateToStep1 =
    steps.find(step => step.number === 1)?.isNavigable ?? true
  const canNavigateToStep3 =
    steps.find(step => step.number === 3)?.isNavigable ?? false

  const uploadedAssetCount =
    Number(Boolean(productImage.dataUrl)) + Number(Boolean(logoImage.dataUrl))
  const assetItems = buildProjectAssetItems({
    productImage,
    logoImage,
    generatedBackgrounds,
    selectedBackground,
    productImageError,
    logoImageError,
    canNavigateToStep1,
    canNavigateToStep3,
    onSelectStep
  })

  return (
    <aside
      aria-label="Studio tools and assets"
      data-testid="ad-studio-left-rail"
      className={cn("ad-rail-container min-w-0", className)}
    >
      <Card className="ad-left-rail-card border-border bg-card shadow-surface overflow-hidden">
        <CardHeader className="border-border/70 border-b px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="text-sm font-semibold tracking-tight">
                Studio Navigation
              </CardTitle>
              <p className="ad-left-rail-step-summary text-muted-foreground mt-0.5 truncate text-[11px]">
                Step {activeStep.number} of {steps.length}: {activeStep.title}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={isMobileExpanded}
              aria-controls={railContentId}
              onClick={() => setIsMobileExpanded(prev => !prev)}
              className="ad-left-rail-toggle h-7 shrink-0 gap-1 px-2 text-xs"
            >
              {isMobileExpanded ? (
                <>
                  <IconChevronUp aria-hidden="true" className="size-3.5" />
                  Hide steps
                </>
              ) : (
                <>
                  <IconChevronDown aria-hidden="true" className="size-3.5" />
                  Show steps
                </>
              )}
            </Button>
          </div>
        </CardHeader>

        <CardContent
          id={railContentId}
          data-collapsed={!isMobileExpanded ? "true" : "false"}
          className="ad-left-rail-body space-y-3 p-3"
        >
          {/* Primary Step 1-4 Workflow Navigation */}
          <nav aria-label="Advertisement Studio progress">
            <ol className="ad-rail-steps-grid">
              {steps.map(step => {
                const Icon = step.icon
                const {
                  isCurrent,
                  isCompleted,
                  isBlocked,
                  isOutdated,
                  badgeLabel,
                  badgeVariant
                } = resolveStepDisplayState(step, blockerStep)

                return (
                  <li key={step.number} className="min-w-0">
                    <button
                      type="button"
                      disabled={!step.isNavigable}
                      aria-current={isCurrent ? "step" : undefined}
                      onClick={() => {
                        if (step.isNavigable) {
                          onSelectStep(step.number)
                        }
                      }}
                      className={cn(
                        "focus-visible:ring-ring focus-visible:ring-offset-background shadow-surface relative flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70",
                        isCurrent &&
                          "border-brand-gold bg-brand-gold-subtle/70 ring-brand-gold/30 ring-1",
                        !isCurrent &&
                          isBlocked &&
                          "border-destructive/60 bg-destructive/5",
                        !isCurrent &&
                          !isBlocked &&
                          isCompleted &&
                          "border-border bg-card hover:border-brand-blue/60 cursor-pointer",
                        !isCurrent &&
                          !isBlocked &&
                          !isCompleted &&
                          step.isNavigable &&
                          "border-border bg-card hover:border-brand-blue/50 cursor-pointer",
                        !isCurrent &&
                          !isBlocked &&
                          !isCompleted &&
                          !step.isNavigable &&
                          "border-border/80 bg-secondary/60"
                      )}
                    >
                      <div
                        className={cn(
                          "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                          isBlocked &&
                            "bg-destructive/15 text-destructive",
                          !isBlocked &&
                            isOutdated &&
                            "bg-brand-gold-subtle text-brand-gold-text",
                          !isBlocked &&
                            !isOutdated &&
                            isCurrent &&
                            "bg-brand-gold text-brand-gold-foreground",
                          !isBlocked &&
                            !isOutdated &&
                            !isCurrent &&
                            isCompleted &&
                            "bg-brand-blue-subtle text-brand-blue-strong",
                          !isBlocked &&
                            !isOutdated &&
                            !isCurrent &&
                            !isCompleted &&
                            "bg-secondary text-muted-foreground"
                        )}
                      >
                        {isBlocked ? (
                          <IconAlertCircle
                            aria-hidden="true"
                            className="size-3.5"
                          />
                        ) : isOutdated ? (
                          <IconAlertTriangle
                            aria-hidden="true"
                            className="size-3.5"
                          />
                        ) : isCompleted ? (
                          <IconCheck aria-hidden="true" className="size-3.5" />
                        ) : !step.isNavigable ? (
                          <IconLock aria-hidden="true" className="size-3.5" />
                        ) : (
                          <Icon aria-hidden="true" className="size-3.5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <p className="text-foreground min-w-0 truncate text-xs font-semibold leading-snug">
                            <span className="sr-only">Step {step.number}: </span>
                            {step.title}
                          </p>
                          <Badge
                            variant={badgeVariant}
                            className="h-4 shrink-0 px-1.5 text-[10px] font-medium"
                          >
                            {badgeLabel}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground mt-1 truncate text-[11px]">
                          {step.description}
                        </p>
                      </div>
                    </button>
                  </li>
                )
              })}
            </ol>
          </nav>

          {/* Creative Assets Summary */}
          <section
            aria-label="Project assets"
            className="border-border/70 border-t pt-3"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-muted-foreground text-[11px] font-semibold uppercase tracking-wider">
                Project Assets
              </p>
              <span className="text-muted-foreground font-mono text-[11px]">
                {uploadedAssetCount}/2 · {generatedBackgrounds.length} bg
              </span>
            </div>

            <div className="ad-rail-assets-grid">
              {assetItems.map(asset => {
                const isThumbnailBroken =
                  Boolean(asset.imageUrl) &&
                  failedThumbnails[asset.key] === asset.imageUrl
                const showThumbnail =
                  Boolean(asset.imageUrl) && !isThumbnailBroken

                return (
                  <button
                    key={asset.key}
                    type="button"
                    disabled={!asset.isNavigable}
                    onClick={() => {
                      if (asset.isNavigable) {
                        asset.onSelect()
                      }
                    }}
                    aria-label={asset.ariaLabel}
                    className={cn(
                      "focus-visible:ring-ring focus-visible:ring-offset-background flex min-w-0 items-center gap-2.5 rounded-lg border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-65",
                      asset.hasError
                        ? "border-destructive/60 bg-destructive/5 hover:border-destructive"
                        : "border-border bg-secondary/40 hover:border-brand-blue/50"
                    )}
                  >
                    <div className="border-border bg-card flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md border">
                      {showThumbnail ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={asset.imageUrl!}
                          alt={asset.imageAlt}
                          onError={() => {
                            if (asset.imageUrl) {
                              setFailedThumbnails(prev => ({
                                ...prev,
                                [asset.key]: asset.imageUrl as string
                              }))
                            }
                          }}
                          className={cn(
                            "size-full",
                            asset.imageFit === "cover"
                              ? "object-cover"
                              : "object-contain p-0.5"
                          )}
                        />
                      ) : asset.hasError ? (
                        <IconAlertCircle
                          aria-hidden="true"
                          className="text-destructive size-4"
                        />
                      ) : asset.isLocked ? (
                        <IconLock
                          aria-hidden="true"
                          className="text-muted-foreground size-4"
                        />
                      ) : (
                        <IconPhoto
                          aria-hidden="true"
                          className="text-muted-foreground size-4"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <p className="text-foreground truncate text-xs font-medium">
                          {asset.label}
                        </p>
                        <Badge
                          variant={asset.statusVariant}
                          className="h-4 shrink-0 px-1.5 text-[10px] font-medium"
                        >
                          {asset.statusLabel}
                        </Badge>
                      </div>
                      <p
                        className={cn(
                          "mt-0.5 truncate text-[11px]",
                          asset.hasError
                            ? "text-destructive"
                            : "text-muted-foreground"
                        )}
                        title={asset.title}
                      >
                        {asset.detailText}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>

          {/* Variations Quick Summary */}
          <section
            aria-label="Variation quick summary"
            className="border-border/70 border-t pt-3"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <IconLayoutGrid
                  aria-hidden="true"
                  className="text-brand-blue-strong size-3.5"
                />
                <p className="text-muted-foreground text-[11px] font-semibold uppercase tracking-wider">
                  Variations
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-[10px]">
                {variations.length} / {MAX_AD_VARIATIONS}
              </Badge>
            </div>

            {canNavigateToStep4 ? (
              <div className="ad-rail-variations-list">
                {variations.map((variation, idx) => {
                  const isActive = variation.id === activeVariationId
                  return (
                    <button
                      key={variation.id}
                      type="button"
                      aria-current={isActive ? "true" : undefined}
                      onClick={() => {
                        onSelectVariation(variation.id)
                        if (currentStep !== 4) {
                          onSelectStep(4)
                        }
                      }}
                      className={cn(
                        "focus-visible:ring-ring focus-visible:ring-offset-background flex min-w-0 max-w-full items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                        isActive
                          ? "border-brand-gold bg-brand-gold-subtle/70 text-foreground font-medium"
                          : "border-border bg-card text-muted-foreground hover:border-brand-blue/50 hover:text-foreground"
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {isActive && (
                          <IconCheck
                            aria-hidden="true"
                            className="text-brand-gold-text size-3 shrink-0"
                          />
                        )}
                        <span className="truncate">
                          {idx + 1}. {variation.name}
                        </span>
                      </span>
                      {isActive && (
                        <Badge
                          variant="gold"
                          className="h-4 shrink-0 px-1.5 text-[10px]"
                        >
                          Active
                        </Badge>
                      )}
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="border-border/80 bg-secondary/40 text-muted-foreground flex items-start gap-2 rounded-md border px-2.5 py-2 text-[11px]">
                <IconLock
                  aria-hidden="true"
                  className="mt-0.5 size-3.5 shrink-0"
                />
                <span>
                  {variations.length === 1
                    ? "1 draft saved"
                    : `${variations.length} drafts saved`}{" "}
                  · Unlocks in Step 4 after selecting a background scene.
                </span>
              </div>
            )}
          </section>
        </CardContent>
      </Card>
    </aside>
  )
}
