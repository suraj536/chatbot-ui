"use client"

import React, { FC, useEffect, useId, useRef, useState } from "react"
import {
  AD_FORMATS,
  AdCompositionInput,
  AdComputedLayout,
  AdFormatName
} from "@/types/adcraft"
import { renderAdCompositionToCanvas } from "@/lib/adcraft/canvas-renderer"
import { IconAlertCircle, IconLoader2 } from "@tabler/icons-react"
import { cn } from "@/lib/utils"

function clearCanvasPixels(canvas: HTMLCanvasElement | null) {
  if (!canvas) return
  try {
    const ctx = canvas.getContext?.("2d")
    if (
      ctx &&
      typeof ctx.clearRect === "function" &&
      canvas.width > 0 &&
      canvas.height > 0
    ) {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
  } catch {
    // Ignore environments without 2D canvas support
  }
}

function buildCanvasAccessibleSummary(
  input: AdCompositionInput,
  format: (typeof AD_FORMATS)[AdFormatName],
  layout: AdComputedLayout | null
): string {
  const dims = layout?.dimensions || format
  const parts: string[] = [
    `Composed ${format.label} advertisement preview (${dims.width} by ${dims.height} pixels).`,
    `Headline: ${input.headline.trim()}.`
  ]

  if (input.primaryText.trim()) {
    parts.push(`Primary text: ${input.primaryText.trim()}.`)
  }
  if (input.styling?.showDescription !== false && input.description?.trim()) {
    parts.push(`Description: ${input.description.trim()}.`)
  }
  if (input.styling?.showBadge !== false && input.badgeText?.trim()) {
    parts.push(`Badge: ${input.badgeText.trim()}.`)
  }
  parts.push(`Call to action: ${input.callToAction.trim()}.`)

  const visualDetails: string[] = [
    input.styling?.useSolidBackground
      ? `solid ${input.styling.backgroundColor || "#0F172A"} background`
      : "background image"
  ]
  if (input.productImage && input.styling?.showProduct !== false) {
    visualDetails.push("product cutout")
  }
  if (input.logoImage && input.styling?.showLogo !== false) {
    visualDetails.push("brand logo")
  }
  parts.push(`Visuals: ${visualDetails.join(", ")}.`)
  parts.push(`Layout: ${input.styling?.textPlacement || "bottom"} text placement.`)

  return parts.join(" ")
}

export interface AdCanvasPreviewProps {
  compositionInput: AdCompositionInput | null
  compositionInputError?: string | null
  onLayoutComputed?: (layout: AdComputedLayout | null) => void
  onRenderError?: (error: string | null) => void
  compact?: boolean
  debounceMs?: number
  showMetaFooter?: boolean
  canvasTestId?: string
  className?: string
}

export const AdCanvasPreview: FC<AdCanvasPreviewProps> = ({
  compositionInput,
  compositionInputError,
  onLayoutComputed,
  onRenderError,
  compact = false,
  debounceMs = 45,
  showMetaFooter = true,
  canvasTestId = "ad-canvas-preview",
  className
}) => {
  const summaryId = useId()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const hasPaintedRef = useRef<boolean>(false)
  const renderSeqRef = useRef<number>(0)
  const onLayoutComputedRef = useRef(onLayoutComputed)
  const onRenderErrorRef = useRef(onRenderError)
  onLayoutComputedRef.current = onLayoutComputed
  onRenderErrorRef.current = onRenderError

  const [isRendering, setIsRendering] = useState<boolean>(false)
  const [renderError, setRenderError] = useState<string | null>(null)
  const [canvasSupported, setCanvasSupported] = useState<boolean>(true)
  const [renderedDimensions, setRenderedDimensions] = useState<{
    width: number
    height: number
  } | null>(null)
  const [renderedLayout, setRenderedLayout] =
    useState<AdComputedLayout | null>(null)

  const activeFormat = compositionInput
    ? AD_FORMATS[compositionInput.format]
    : AD_FORMATS.square

  useEffect(() => {
    const seqRef = renderSeqRef
    const targetCanvas = canvasRef.current
    if (!compositionInput || !targetCanvas) {
      if (hasPaintedRef.current) {
        clearCanvasPixels(targetCanvas)
        hasPaintedRef.current = false
      }
      setIsRendering(false)
      setRenderError(null)
      setRenderedDimensions(null)
      setRenderedLayout(null)
      onRenderErrorRef.current?.(null)
      onLayoutComputedRef.current?.(null)
      return
    }

    const seq = ++seqRef.current
    setIsRendering(true)

    const timerId = setTimeout(async () => {
      try {
        const result = await renderAdCompositionToCanvas(
          compositionInput,
          targetCanvas
        )
        if (seq !== seqRef.current) return
        hasPaintedRef.current = true
        setCanvasSupported(true)
        setRenderError(null)
        setRenderedDimensions(result.layout.dimensions)
        setRenderedLayout(result.layout)
        onRenderErrorRef.current?.(null)
        onLayoutComputedRef.current?.(result.layout)
      } catch (err: any) {
        if (seq !== seqRef.current) return
        if (hasPaintedRef.current) {
          clearCanvasPixels(targetCanvas)
          hasPaintedRef.current = false
        }
        setRenderedDimensions(null)
        setRenderedLayout(null)
        const msg =
          typeof err?.message === "string" && err.message.trim()
            ? err.message.trim()
            : "Failed to render advertisement canvas preview."
        if (msg.includes("Failed to acquire 2D rendering context")) {
          setCanvasSupported(false)
          setRenderError(null)
          onRenderErrorRef.current?.(null)
        } else {
          setRenderError(msg)
          onRenderErrorRef.current?.(msg)
        }
        onLayoutComputedRef.current?.(null)
      } finally {
        if (seq === seqRef.current) {
          setIsRendering(false)
        }
      }
    }, Math.max(0, debounceMs))

    return () => {
      clearTimeout(timerId)
      seqRef.current++
    }
  }, [compositionInput, debounceMs])

  const displayError = compositionInputError || renderError
  const hasComposedSummary = Boolean(
    !compact &&
      canvasSupported &&
      compositionInput &&
      renderedDimensions &&
      !displayError
  )
  const accessibleSummary =
    hasComposedSummary && compositionInput
      ? buildCanvasAccessibleSummary(
          compositionInput,
          activeFormat,
          renderedLayout
        )
      : null

  const canvasAriaLabel = compact
    ? `Variation canvas preview (${activeFormat.width} by ${activeFormat.height} pixels)`
    : `Live composed advertisement preview (${activeFormat.width} by ${activeFormat.height} pixels)`

  return (
    <div className={cn(compact ? "space-y-1.5" : "space-y-2.5", className)}>
      <div
        className={cn(
          "border-border bg-secondary/80 relative flex w-full items-center justify-center overflow-hidden rounded-lg border",
          compact ? "p-1" : "p-2.5 sm:p-3.5"
        )}
      >
        <div
          data-testid="ad-canvas-aspect-frame"
          data-format={activeFormat.name}
          data-compact={compact ? "true" : "false"}
          className={cn(
            "ad-artboard-frame border-border bg-card shadow-surface relative w-full overflow-hidden rounded-md border",
            compact
              ? "max-w-[260px]"
              : activeFormat.name === "story"
                ? "max-w-[250px] sm:max-w-[260px]"
                : activeFormat.name === "portrait"
                  ? "max-w-[320px]"
                  : activeFormat.name === "landscape"
                    ? "max-w-[420px]"
                    : "max-w-[380px]",
            activeFormat.name === "square" && "aspect-square",
            activeFormat.name === "portrait" && "aspect-[4/5]",
            activeFormat.name === "story" && "aspect-[9/16]",
            activeFormat.name === "landscape" && "aspect-[1.91/1]"
          )}
        >
          <canvas
            ref={canvasRef}
            data-testid={canvasTestId}
            aria-label={canvasAriaLabel}
            aria-describedby={hasComposedSummary ? summaryId : undefined}
            className="block size-full object-contain"
          />

          {hasComposedSummary && accessibleSummary && (
            <span
              id={summaryId}
              data-testid="ad-canvas-sr-summary"
              className="sr-only"
            >
              {accessibleSummary}
            </span>
          )}

          {!canvasSupported && compositionInput && (
            <div
              data-testid="ad-canvas-fallback-summary"
              className={cn(
                "bg-card/95 text-foreground absolute inset-0 flex min-h-0 flex-col justify-between gap-2 overflow-y-auto break-words",
                compact || activeFormat.name === "landscape"
                  ? "p-2.5 text-[11px]"
                  : "p-4 text-xs"
              )}
            >
              <div className="space-y-1">
                <p className="font-semibold">{compositionInput.headline}</p>
                <p className="text-muted-foreground line-clamp-3">
                  {compositionInput.primaryText}
                </p>
                {compositionInput.description && (
                  <p className="text-muted-foreground text-[11px]">
                    {compositionInput.description}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {compositionInput.badgeText && (
                  <span className="border-border bg-secondary text-foreground rounded border px-2 py-0.5 text-[10px] font-semibold">
                    {compositionInput.badgeText}
                  </span>
                )}
                <span className="bg-primary text-primary-foreground rounded px-2.5 py-1 text-[10px] font-semibold">
                  {compositionInput.callToAction}
                </span>
              </div>
            </div>
          )}

          {!compact && !compositionInput && !displayError && !isRendering && (
            <div
              data-testid="ad-canvas-empty-state"
              className="text-muted-foreground absolute inset-0 flex flex-col items-center justify-center p-4 text-center"
            >
              <p className="text-foreground text-xs font-medium">
                Canvas ready for composition
              </p>
              <p className="mt-1 max-w-[240px] text-[11px]">
                Complete required headline, copy, CTA, and background to render the live HTML5 Canvas.
              </p>
            </div>
          )}

          {isRendering && (
            <div
              aria-hidden={compact ? "true" : undefined}
              aria-live={compact ? undefined : "polite"}
              className="border-brand-blue/30 bg-card/95 text-brand-blue-strong shadow-surface absolute right-2 top-2 flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium backdrop-blur-sm"
            >
              <IconLoader2 aria-hidden="true" className="size-3 animate-spin" />
              Rendering
            </div>
          )}
        </div>
      </div>

      {showMetaFooter && renderedDimensions && !displayError && (
        <p className="border-border bg-secondary/60 text-muted-foreground rounded-md border px-3 py-1.5 text-center text-[11px]">
          HTML5 Canvas rendered at {renderedDimensions.width} ×{" "}
          {renderedDimensions.height} px ({activeFormat.label})
        </p>
      )}

      {displayError && (
        <div
          role={compact ? undefined : "status"}
          aria-live={compact ? undefined : "polite"}
          aria-atomic={compact ? undefined : "true"}
          className="border-destructive/40 bg-destructive/5 text-destructive flex items-start gap-2 rounded-lg border p-3 text-xs"
        >
          <IconAlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">Composition Preview Notice</p>
            <p className="text-muted-foreground mt-0.5">{displayError}</p>
          </div>
        </div>
      )}
    </div>
  )
}
