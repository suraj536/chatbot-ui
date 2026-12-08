"use client"

import React, { FC, useCallback, useEffect, useRef, useState } from "react"
import {
  AD_FORMATS,
  AD_PLATFORMS,
  AD_TONES,
  AdFormatName,
  AdPlatform,
  AdTone
} from "@/types/adcraft"
import {
  AdStudioAsset,
  AdStudioConfig,
  ALLOWED_IMAGE_TYPES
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
  IconArrowRight,
  IconChevronDown,
  IconChevronUp,
  IconPhoto,
  IconPlus,
  IconTrash,
  IconUpload,
  IconX
} from "@tabler/icons-react"
import { cn } from "@/lib/utils"

export interface AdStudioConfigStepProps {
  config: AdStudioConfig
  productImage: AdStudioAsset
  logoImage: AdStudioAsset
  validationErrors: Record<string, string>
  validationAttemptCount?: number
  recoveryFieldKey?: string | null
  onValidationFocusFallback?: () => void
  onValidationFocusResolved?: () => void
  onConfigChange: (field: keyof AdStudioConfig, value: any) => void
  onProductImageSelect: (file: File) => Promise<boolean>
  onProductImageRemove: () => void
  onLogoImageSelect: (file: File) => Promise<boolean>
  onLogoImageRemove: () => void
  onContinue: () => void
}

interface Step1ValidationTarget {
  key: keyof AdStudioConfig
  elementId: string
  inCommercialPanel: boolean
}

const STEP1_DOM_FIELD_ORDER: readonly Step1ValidationTarget[] = [
  { key: "productName", elementId: "productName", inCommercialPanel: false },
  {
    key: "productDescription",
    elementId: "productDescription",
    inCommercialPanel: false
  },
  { key: "brandName", elementId: "brandName", inCommercialPanel: true },
  { key: "callToAction", elementId: "callToAction", inCommercialPanel: true },
  { key: "price", elementId: "price", inCommercialPanel: true },
  { key: "offer", elementId: "offer", inCommercialPanel: true },
  { key: "targetAudience", elementId: "targetAudience", inCommercialPanel: true },
  {
    key: "campaignObjective",
    elementId: "campaignObjective",
    inCommercialPanel: true
  },
  {
    key: "productFeatures",
    elementId: "featureInput",
    inCommercialPanel: true
  }
]

const COMMERCIAL_TEXT_FIELDS: ReadonlyArray<{
  key:
  | "brandName"
  | "callToAction"
  | "price"
  | "offer"
  | "targetAudience"
  | "campaignObjective"
  id: string
  label: string
  placeholder: string
  maxLength: number
}> = [
    {
      key: "brandName",
      id: "brandName",
      label: "Brand Name",
      placeholder: "e.g., Lumina Audio",
      maxLength: 100
    },
    {
      key: "callToAction",
      id: "callToAction",
      label: "Call to Action (CTA)",
      placeholder: "e.g., Shop Now, Claim 20% Off",
      maxLength: 60
    },
    {
      key: "price",
      id: "price",
      label: "Price Display",
      placeholder: "e.g., $199 or ₹4,999",
      maxLength: 50
    },
    {
      key: "offer",
      id: "offer",
      label: "Promotional Offer",
      placeholder: "e.g., 20% OFF Limited Time",
      maxLength: 100
    },
    {
      key: "targetAudience",
      id: "targetAudience",
      label: "Target Audience",
      placeholder: "e.g., Remote professionals and audiophiles",
      maxLength: 300
    },
    {
      key: "campaignObjective",
      id: "campaignObjective",
      label: "Campaign Objective",
      placeholder: "e.g., Product launch awareness",
      maxLength: 80
    }
  ]

function isFocusableElement(
  el: HTMLElement | null
): el is HTMLElement {
  if (!el || el.hidden || el.getAttribute("aria-hidden") === "true") {
    return false
  }
  const maybeDisableable = el as HTMLInputElement
  return !maybeDisableable.disabled
}

function formatFileSize(bytes: number | null): string {
  if (!bytes) return "0 B"
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const CHECKERBOARD_PREVIEW_STYLE: React.CSSProperties = {
  backgroundImage:
    "linear-gradient(45deg, rgba(128,128,128,0.14) 25%, transparent 25%, transparent 75%, rgba(128,128,128,0.14) 75%), linear-gradient(45deg, rgba(128,128,128,0.14) 25%, transparent 25%, transparent 75%, rgba(128,128,128,0.14) 75%)",
  backgroundPosition: "0 0, 6px 6px",
  backgroundSize: "12px 12px"
}

export const AdStudioConfigStep: FC<AdStudioConfigStepProps> = ({
  config,
  productImage,
  logoImage,
  validationErrors,
  validationAttemptCount = 0,
  recoveryFieldKey,
  onValidationFocusFallback,
  onValidationFocusResolved,
  onConfigChange,
  onProductImageSelect,
  onProductImageRemove,
  onLogoImageSelect,
  onLogoImageRemove,
  onContinue
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [isDraggingProduct, setIsDraggingProduct] = useState(false)
  const [isDraggingLogo, setIsDraggingLogo] = useState(false)
  const [featureInputText, setFeatureInputText] = useState("")

  const productFileInputRef = useRef<HTMLInputElement>(null)
  const logoFileInputRef = useRef<HTMLInputElement>(null)
  const commercialPanelRef = useRef<HTMLDivElement>(null)
  const lastHandledAttemptRef = useRef<number>(0)
  const pendingFocusTargetRef = useRef<Step1ValidationTarget | null>(null)

  const focusStep1Target = useCallback(
    (target: Step1ValidationTarget): boolean => {
      const primaryEl = document.getElementById(target.elementId)
      if (isFocusableElement(primaryEl)) {
        primaryEl.focus()
        return true
      }
      if (target.key === "productFeatures") {
        const removeButtons = commercialPanelRef.current
          ? Array.from(
            commercialPanelRef.current.querySelectorAll<HTMLButtonElement>(
              'button[data-feature-remove="true"]'
            )
          )
          : []
        const firstEnabledRemove = removeButtons.find(btn =>
          isFocusableElement(btn)
        )
        if (firstEnabledRemove) {
          firstEnabledRemove.focus()
          return true
        }
        const featureErrorEl = document.getElementById("productFeatures-error")
        if (isFocusableElement(featureErrorEl)) {
          featureErrorEl.focus()
          return true
        }
      }
      return false
    },
    []
  )

  useEffect(() => {
    if (validationAttemptCount <= 0) return
    if (validationAttemptCount === lastHandledAttemptRef.current) return
    lastHandledAttemptRef.current = validationAttemptCount

    const targetEntry = recoveryFieldKey
      ? STEP1_DOM_FIELD_ORDER.find(
        entry =>
          entry.key === recoveryFieldKey &&
          Boolean(validationErrors[entry.key])
      )
      : STEP1_DOM_FIELD_ORDER.find(entry => Boolean(validationErrors[entry.key]))

    if (!targetEntry) {
      pendingFocusTargetRef.current = null
      onValidationFocusFallback?.()
      return
    }

    if (targetEntry.inCommercialPanel && !showAdvanced) {
      pendingFocusTargetRef.current = targetEntry
      setShowAdvanced(true)
      return
    }

    pendingFocusTargetRef.current = null
    if (focusStep1Target(targetEntry)) {
      onValidationFocusResolved?.()
    } else {
      onValidationFocusFallback?.()
    }
  }, [
    focusStep1Target,
    onValidationFocusFallback,
    onValidationFocusResolved,
    recoveryFieldKey,
    showAdvanced,
    validationAttemptCount,
    validationErrors
  ])

  useEffect(() => {
    const pending = pendingFocusTargetRef.current
    if (!pending || !showAdvanced) return
    pendingFocusTargetRef.current = null
    if (validationErrors[pending.key] && focusStep1Target(pending)) {
      onValidationFocusResolved?.()
      return
    }
    onValidationFocusFallback?.()
  }, [
    focusStep1Target,
    onValidationFocusFallback,
    onValidationFocusResolved,
    showAdvanced,
    validationErrors
  ])

  const handleAddFeature = () => {
    const trimmed = featureInputText.trim()
    if (!trimmed) return
    if (config.productFeatures.length >= 10) return
    const isDuplicate = config.productFeatures.some(
      f => f.trim().toLowerCase() === trimmed.toLowerCase()
    )
    if (isDuplicate) return
    onConfigChange("productFeatures", [...config.productFeatures, trimmed])
    setFeatureInputText("")
  }

  const handleRemoveFeature = (indexToRemove: number) => {
    onConfigChange(
      "productFeatures",
      config.productFeatures.filter((_, i) => i !== indexToRemove)
    )
  }

  // Product drag and drop handlers
  const handleProductDrop = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingProduct(false)
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await onProductImageSelect(e.dataTransfer.files[0])
    }
  }

  // Logo drag and drop handlers
  const handleLogoDrop = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingLogo(false)
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await onLogoImageSelect(e.dataTransfer.files[0])
    }
  }

  const populatedCommercialCount =
    COMMERCIAL_TEXT_FIELDS.reduce(
      (count, field) => (config[field.key].trim() ? count + 1 : count),
      0
    ) + (config.productFeatures.length > 0 ? 1 : 0)

  return (
    <div className="ad-properties-container space-y-3.5">
      {/* 1. Core Product Info */}
      <Card className="border-border bg-card shadow-surface overflow-hidden">
        <CardHeader className="border-border/70 border-b px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base font-semibold tracking-tight">
              Product Information
            </CardTitle>
            <Badge variant="gold" className="text-[11px] font-medium">
              Required
            </Badge>
          </div>
          <CardDescription className="text-xs">
            Specify your product details. AdCraft uses these to generate targeted advertising copy and visual concepts.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 px-4 pb-4 pt-3.5">
          {/* Product Name */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="productName" className="flex items-center gap-1">
                Product Name <span className="text-destructive">*</span>
              </Label>
              <span className="text-muted-foreground text-xs">
                {config.productName.length}/120
              </span>
            </div>
            <Input
              id="productName"
              placeholder="e.g., Lumina Pro ANC Wireless Headphones"
              value={config.productName}
              maxLength={120}
              aria-required="true"
              aria-invalid={Boolean(validationErrors.productName)}
              aria-describedby={
                validationErrors.productName ? "productName-error" : undefined
              }
              onChange={e => onConfigChange("productName", e.target.value)}
              className={cn(
                validationErrors.productName &&
                "border-destructive focus-visible:ring-destructive"
              )}
            />
            {validationErrors.productName && (
              <p
                id="productName-error"
                role="alert"
                className="text-destructive flex min-w-0 items-start gap-1 break-words text-xs"
              >
                <IconAlertCircle
                  aria-hidden="true"
                  className="mt-0.5 size-3.5 shrink-0"
                />
                {validationErrors.productName}
              </p>
            )}
          </div>

          {/* Product Description */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label
                htmlFor="productDescription"
                className="flex items-center gap-1"
              >
                Product Description <span className="text-destructive">*</span>
              </Label>
              <span className="text-muted-foreground text-xs">
                {config.productDescription.length}/2000
              </span>
            </div>
            <TextareaAutosize
              id="productDescription"
              value={config.productDescription}
              onValueChange={val => onConfigChange("productDescription", val)}
              minRows={3}
              maxRows={8}
              maxLength={2000}
              aria-required="true"
              aria-invalid={Boolean(validationErrors.productDescription)}
              aria-describedby={
                validationErrors.productDescription
                  ? "productDescription-error"
                  : undefined
              }
              placeholder="Describe your product's key benefits, unique features, and the primary problem it solves for customers..."
              className={cn(
                validationErrors.productDescription &&
                "border-destructive focus-visible:ring-destructive"
              )}
            />
            {validationErrors.productDescription && (
              <p
                id="productDescription-error"
                role="alert"
                className="text-destructive flex min-w-0 items-start gap-1 break-words text-xs"
              >
                <IconAlertCircle
                  aria-hidden="true"
                  className="mt-0.5 size-3.5 shrink-0"
                />
                {validationErrors.productDescription}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 2. Format & Strategy */}
      <Card className="border-border bg-card shadow-surface overflow-hidden">
        <CardHeader className="border-border/70 border-b px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base font-semibold tracking-tight">
              Creative Format & Strategy
            </CardTitle>
            <Badge variant="blue" className="text-[11px] font-medium">
              {AD_FORMATS[config.format].label}
            </Badge>
          </div>
          <CardDescription className="text-xs">
            Choose the target canvas aspect ratio, publishing platform, and tone of voice.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3.5 px-4 pb-4 pt-3.5">
          {/* Format Selection Cards */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label>Creative Format</Label>
              <span className="text-muted-foreground text-xs">
                {AD_FORMATS[config.format].width} × {AD_FORMATS[config.format].height} px
              </span>
            </div>
            <div className="ad-prop-format-grid">
              {(Object.keys(AD_FORMATS) as AdFormatName[]).map(formatKey => {
                const format = AD_FORMATS[formatKey]
                const isSelected = config.format === formatKey

                return (
                  <button
                    key={formatKey}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onConfigChange("format", formatKey)}
                    className={cn(
                      "ring-offset-background focus-visible:ring-ring flex flex-col items-center justify-between rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                      isSelected
                        ? "border-brand-gold bg-brand-gold-subtle/60 shadow-surface ring-brand-gold/25 ring-1"
                        : "border-border bg-card hover:border-brand-blue/50 hover:bg-secondary/40"
                    )}
                  >
                    <div className="mb-2 flex h-14 w-full items-center justify-center">
                      <div
                        className={cn(
                          "rounded border-2 transition-colors",
                          isSelected
                            ? "border-brand-gold bg-brand-gold/20"
                            : "border-border bg-secondary/70",
                          formatKey === "square" && "size-10",
                          formatKey === "portrait" && "h-12 w-9",
                          formatKey === "story" && "h-14 w-8",
                          formatKey === "landscape" && "h-7 w-14"
                        )}
                      />
                    </div>
                    <div className="w-full text-center">
                      <p className="text-foreground text-xs font-semibold leading-tight">
                        {format.label}
                      </p>
                      <p className="text-muted-foreground mt-0.5 text-[11px]">
                        {format.width}×{format.height}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Platform & Tone Selectors */}
          <div className="ad-prop-grid-2">
            {/* Platform */}
            <div className="min-w-0 space-y-2">
              <Label htmlFor="platformSelect">Target Platform</Label>
              <select
                id="platformSelect"
                value={config.platform}
                onChange={e => onConfigChange("platform", e.target.value as AdPlatform)}
                className="border-input bg-card text-foreground shadow-surface ring-offset-background focus-visible:ring-ring flex h-10 w-full min-w-0 max-w-full rounded-md border px-3 py-2 text-sm capitalize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              >
                {AD_PLATFORMS.map(p => (
                  <option key={p} value={p} className="capitalize">
                    {p}
                  </option>
                ))}
              </select>
            </div>

            {/* Tone */}
            <div className="min-w-0 space-y-2">
              <Label htmlFor="toneSelect">Brand Tone</Label>
              <select
                id="toneSelect"
                value={config.tone}
                onChange={e => onConfigChange("tone", e.target.value as AdTone)}
                className="border-input bg-card text-foreground shadow-surface ring-offset-background focus-visible:ring-ring flex h-10 w-full min-w-0 max-w-full rounded-md border px-3 py-2 text-sm capitalize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              >
                {AD_TONES.map(t => (
                  <option key={t} value={t} className="capitalize">
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 3. Visual Assets (Product Image & Logo) */}
      <Card className="border-border bg-card shadow-surface overflow-hidden">
        <CardHeader className="border-border/70 border-b px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base font-semibold tracking-tight">
              Visual Assets
            </CardTitle>
            <Badge variant="outline" className="text-[11px] font-normal">
              Optional Cutouts
            </Badge>
          </div>
          <CardDescription className="text-xs">
            Upload your isolated product photography and optional brand logo. Images are stored securely in browser memory only.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3.5 px-4 pb-4 pt-3.5">
          {/* Product Image Uploader */}
          <div className="space-y-2">
            <Label className="flex flex-wrap items-center justify-between gap-2">
              <span>Product Image</span>
              <span className="text-muted-foreground text-xs font-normal">
                PNG, JPEG, WebP (Max 10MB)
              </span>
            </Label>

            <input
              ref={productFileInputRef}
              type="file"
              accept={ALLOWED_IMAGE_TYPES.join(",")}
              aria-hidden="true"
              tabIndex={-1}
              className="hidden"
              onChange={e => {
                if (e.target.files && e.target.files[0]) {
                  onProductImageSelect(e.target.files[0])
                  e.target.value = ""
                }
              }}
            />

            {productImage.dataUrl ? (
              <div className="border-border bg-secondary/50 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3.5">
                <div className="flex min-w-0 items-center space-x-3 overflow-hidden">
                  <div
                    data-testid="step1-product-preview-frame"
                    style={CHECKERBOARD_PREVIEW_STYLE}
                    className="border-border bg-card shadow-surface relative size-14 shrink-0 overflow-hidden rounded-md border"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={productImage.dataUrl}
                      alt="Product preview"
                      className="size-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-sm font-medium">
                      {productImage.name || "Product image"}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {formatFileSize(productImage.size)}
                      {productImage.width && productImage.height
                        ? ` • ${productImage.width} × ${productImage.height} px`
                        : ""}
                    </p>
                    {typeof productImage.hasAlpha === "boolean" && (
                      <Badge
                        variant={productImage.hasAlpha ? "blue" : "outline"}
                        className="h-4 px-1.5 text-[10px] font-medium"
                      >
                        {productImage.hasAlpha ? "Transparent Cutout" : "Opaque Photo"}
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => productFileInputRef.current?.click()}
                    className="h-8 text-xs"
                  >
                    Replace
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onProductImageRemove}
                    className="text-destructive hover:bg-destructive/10 h-8 text-xs"
                  >
                    <IconTrash aria-hidden="true" className="mr-1 size-4" />
                    Remove
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                aria-label="Upload product image"
                aria-describedby={
                  validationErrors.productImage ? "productImage-error" : undefined
                }
                onDragEnter={e => {
                  e.preventDefault()
                  e.stopPropagation()
                  setIsDraggingProduct(true)
                }}
                onDragOver={e => {
                  e.preventDefault()
                  e.stopPropagation()
                  setIsDraggingProduct(true)
                }}
                onDragLeave={e => {
                  e.preventDefault()
                  e.stopPropagation()
                  setIsDraggingProduct(false)
                }}
                onDrop={handleProductDrop}
                onClick={() => productFileInputRef.current?.click()}
                className={cn(
                  "ring-offset-background focus-visible:ring-ring flex w-full cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                  isDraggingProduct
                    ? "border-brand-gold bg-brand-gold-subtle/50"
                    : "border-border bg-secondary/35 hover:border-brand-blue/60 hover:bg-secondary/60",
                  validationErrors.productImage && "border-destructive bg-destructive/5"
                )}
              >
                <span className="border-border bg-card text-brand-blue-strong shadow-surface mb-2.5 flex size-10 items-center justify-center rounded-full border">
                  <IconUpload aria-hidden="true" className="size-5" />
                </span>
                <span className="text-foreground text-sm font-medium">
                  Click to upload product image or drag and drop
                </span>
                <span className="text-muted-foreground mt-1 text-xs">
                  Transparent PNG or isolated product photography recommended
                </span>
              </button>
            )}

            {validationErrors.productImage && (
              <p
                id="productImage-error"
                role="alert"
                className="text-destructive flex min-w-0 items-start gap-1 break-words text-xs"
              >
                <IconAlertCircle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                {validationErrors.productImage}
              </p>
            )}
          </div>

          {/* Brand Logo Uploader (Optional) */}
          <div className="space-y-2">
            <Label className="flex flex-wrap items-center justify-between gap-2">
              <span>Brand Logo (Optional)</span>
              <span className="text-muted-foreground text-xs font-normal">
                PNG, JPEG, WebP (Max 10MB)
              </span>
            </Label>

            <input
              ref={logoFileInputRef}
              type="file"
              accept={ALLOWED_IMAGE_TYPES.join(",")}
              aria-hidden="true"
              tabIndex={-1}
              className="hidden"
              onChange={e => {
                if (e.target.files && e.target.files[0]) {
                  onLogoImageSelect(e.target.files[0])
                  e.target.value = ""
                }
              }}
            />

            {logoImage.dataUrl ? (
              <div className="border-border bg-secondary/50 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3.5">
                <div className="flex min-w-0 items-center space-x-3 overflow-hidden">
                  <div className="border-border bg-card shadow-surface relative size-12 shrink-0 overflow-hidden rounded-md border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={logoImage.dataUrl}
                      alt="Brand logo preview"
                      className="size-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-sm font-medium">
                      {logoImage.name || "Brand logo"}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {formatFileSize(logoImage.size)}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => logoFileInputRef.current?.click()}
                    className="h-8 text-xs"
                  >
                    Replace
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onLogoImageRemove}
                    className="text-destructive hover:bg-destructive/10 h-8 text-xs"
                  >
                    <IconTrash aria-hidden="true" className="mr-1 size-4" />
                    Remove
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                aria-label="Upload brand logo (Optional)"
                aria-describedby={
                  validationErrors.logoImage ? "logoImage-error" : undefined
                }
                onDragEnter={e => {
                  e.preventDefault()
                  e.stopPropagation()
                  setIsDraggingLogo(true)
                }}
                onDragOver={e => {
                  e.preventDefault()
                  e.stopPropagation()
                  setIsDraggingLogo(true)
                }}
                onDragLeave={e => {
                  e.preventDefault()
                  e.stopPropagation()
                  setIsDraggingLogo(false)
                }}
                onDrop={handleLogoDrop}
                onClick={() => logoFileInputRef.current?.click()}
                className={cn(
                  "ring-offset-background focus-visible:ring-ring flex w-full cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-4 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                  isDraggingLogo
                    ? "border-brand-gold bg-brand-gold-subtle/50"
                    : "border-border bg-secondary/35 hover:border-brand-blue/60 hover:bg-secondary/60",
                  validationErrors.logoImage && "border-destructive bg-destructive/5"
                )}
              >
                <span className="border-border bg-card text-muted-foreground shadow-surface mb-1.5 flex size-8 items-center justify-center rounded-full border">
                  <IconPhoto aria-hidden="true" className="size-4" />
                </span>
                <span className="text-foreground text-xs font-medium">
                  Upload brand logo (Optional)
                </span>
                <span className="text-muted-foreground text-[11px]">
                  Transparent PNG works best
                </span>
              </button>
            )}

            {validationErrors.logoImage && (
              <p
                id="logoImage-error"
                role="alert"
                className="text-destructive flex min-w-0 items-start gap-1 break-words text-xs"
              >
                <IconAlertCircle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                {validationErrors.logoImage}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 4. Optional Campaign & Commercial Details */}
      <Card className="border-border bg-card shadow-surface overflow-hidden">
        <CardHeader className={cn("px-4 py-3", showAdvanced && "border-border/70 border-b")}>
          <div className="space-y-1.5">
            <CardTitle className="text-base font-semibold tracking-tight">
              <button
                type="button"
                aria-expanded={showAdvanced}
                aria-controls="commercial-details-panel"
                onClick={() => setShowAdvanced(prev => !prev)}
                className="ring-offset-background focus-visible:ring-ring flex w-full items-center justify-between gap-2 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              >
                <span>Commercial Details & Campaign Settings</span>
                <span className="flex shrink-0 items-center gap-2">
                  {populatedCommercialCount > 0 && (
                    <Badge variant="blue" className="text-[10px] font-medium">
                      {populatedCommercialCount} filled
                    </Badge>
                  )}
                  {showAdvanced ? (
                    <IconChevronUp
                      aria-hidden="true"
                      className="text-muted-foreground size-5 shrink-0"
                    />
                  ) : (
                    <IconChevronDown
                      aria-hidden="true"
                      className="text-muted-foreground size-5 shrink-0"
                    />
                  )}
                </span>
              </button>
            </CardTitle>
            <CardDescription className="text-xs">
              Optional promotional offers, pricing, brand name, and custom call to action.
            </CardDescription>
          </div>
        </CardHeader>
        {showAdvanced && (
          <CardContent
            ref={commercialPanelRef}
            id="commercial-details-panel"
            className="space-y-3.5 px-4 pb-4 pt-3.5"
          >
            <div className="ad-prop-grid-2">
              {COMMERCIAL_TEXT_FIELDS.map(field => {
                const fieldError = validationErrors[field.key]
                const errorId = `${field.id}-error`
                return (
                  <div key={field.key} className="min-w-0 space-y-1.5">
                    <Label htmlFor={field.id}>{field.label}</Label>
                    <Input
                      id={field.id}
                      placeholder={field.placeholder}
                      value={config[field.key]}
                      maxLength={field.maxLength}
                      aria-invalid={Boolean(fieldError)}
                      aria-describedby={fieldError ? errorId : undefined}
                      onChange={e => onConfigChange(field.key, e.target.value)}
                      className={cn(
                        fieldError &&
                        "border-destructive focus-visible:ring-destructive"
                      )}
                    />
                    {fieldError && (
                      <p
                        id={errorId}
                        role="alert"
                        className="text-destructive flex min-w-0 items-start gap-1 break-words text-xs"
                      >
                        <IconAlertCircle
                          aria-hidden="true"
                          className="mt-0.5 size-3.5 shrink-0"
                        />
                        {fieldError}
                      </p>
                    )}
                  </div>
                )
              })}

              {/* Product Features */}
              <div className="ad-prop-span-2 min-w-0 space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="featureInput">Key Product Features (Optional)</Label>
                  <span className="text-muted-foreground text-xs">
                    {config.productFeatures.length}/10 features
                  </span>
                </div>
                <div className="flex gap-2">
                  <Input
                    id="featureInput"
                    placeholder="e.g., 40-hour battery life with fast charging"
                    value={featureInputText}
                    maxLength={200}
                    disabled={config.productFeatures.length >= 10}
                    aria-invalid={Boolean(validationErrors.productFeatures)}
                    aria-describedby={
                      validationErrors.productFeatures
                        ? "productFeatures-error"
                        : undefined
                    }
                    onChange={e => setFeatureInputText(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        handleAddFeature()
                      }
                    }}
                    className={cn(
                      validationErrors.productFeatures &&
                      "border-destructive focus-visible:ring-destructive"
                    )}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleAddFeature}
                    disabled={!featureInputText.trim() || config.productFeatures.length >= 10}
                    className="shrink-0"
                  >
                    <IconPlus className="mr-1 size-4" />
                    Add
                  </Button>
                </div>
                {config.productFeatures.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {config.productFeatures.map((feat, index) => (
                      <Badge
                        key={index}
                        variant="secondary"
                        className="max-w-full gap-1.5 py-1 pl-2.5 pr-1.5 text-xs font-normal"
                      >
                        <span className="min-w-0 truncate">{feat}</span>
                        <button
                          type="button"
                          data-feature-remove="true"
                          onClick={() => handleRemoveFeature(index)}
                          className="hover:bg-secondary focus-visible:ring-ring text-muted-foreground hover:text-foreground rounded-full p-0.5 focus-visible:outline-none focus-visible:ring-2"
                          title="Remove feature"
                          aria-label={`Remove feature ${feat}`}
                        >
                          <IconX aria-hidden="true" className="size-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                )}
                {validationErrors.productFeatures && (
                  <p
                    id="productFeatures-error"
                    role="alert"
                    tabIndex={-1}
                    className="text-destructive ring-offset-background focus-visible:ring-ring flex min-w-0 items-start gap-1 break-words rounded-sm text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                  >
                    <IconAlertCircle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                    {validationErrors.productFeatures}
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      {/* 5. Advance Step Action */}
      <div className="border-border bg-card shadow-surface flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3">
        <p className="text-muted-foreground min-w-0 flex-1 text-xs">
          Step 1 of 4: Setup parameters before generating AI advertising copy.
        </p>
        <Button
          type="button"
          onClick={onContinue}
          className="h-auto min-h-10 w-full gap-2 whitespace-normal py-2 text-center sm:w-auto"
        >
          <span>Continue to Copy Generation</span>
          <IconArrowRight aria-hidden="true" className="size-4 shrink-0" />
        </Button>
      </div>
    </div>
  )
}
