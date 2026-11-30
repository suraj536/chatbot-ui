"use client"

import React, { FC, useEffect, useRef, useState } from "react"
import {
  AD_FORMATS,
  AdCompositionInput,
  AdComputedLayout
} from "@/types/adcraft"
import { renderAdCompositionToCanvas } from "@/lib/adcraft/canvas-renderer"
import { IconAlertCircle, IconLoader2 } from "@tabler/icons-react"
import { cn } from "@/lib/utils"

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
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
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

  const activeFormat = compositionInput
    ? AD_FORMATS[compositionInput.format]
    : AD_FORMATS.square

  useEffect(() => {
    const seqRef = renderSeqRef
    const targetCanvas = canvasRef.current
    if (!compositionInput || !targetCanvas) {
      setIsRendering(false)
      setRenderError(null)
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
        setCanvasSupported(true)
        setRenderError(null)
        setRenderedDimensions(result.layout.dimensions)
        onRenderErrorRef.current?.(null)
        onLayoutComputedRef.current?.(result.layout)
      } catch (err: any) {
        if (seq !== seqRef.current) return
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

  return (
    <div className={cn(compact ? "space-y-1.5" : "space-y-3", className)}>
      <div
        className={cn(
          "bg-muted/40 relative flex w-full items-center justify-center overflow-hidden rounded-lg border-2 border-dashed",
          compact ? "p-1.5" : "p-3"
        )}
      >
        <div
          className={cn(
            "bg-background relative w-full overflow-hidden rounded-md border shadow-sm",
            compact ? "max-w-[260px]" : "max-w-[380px]",
            activeFormat.name === "square" && "aspect-square",
            activeFormat.name === "portrait" && "aspect-[4/5]",
            activeFormat.name === "story" && "aspect-[9/16]",
            activeFormat.name === "landscape" && "aspect-[1.91/1]"
          )}
        >
          <canvas
            ref={canvasRef}
            data-testid={canvasTestId}
            aria-label={`Live composed advertisement preview (${activeFormat.width} by ${activeFormat.height} pixels)`}
            className="block size-full object-contain"
          />

          {!canvasSupported && compositionInput && (
            <div
              data-testid="ad-canvas-fallback-summary"
              className={cn(
                "bg-background/95 absolute inset-0 flex flex-col justify-between",
                compact ? "p-2.5 text-[11px]" : "p-4 text-xs"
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
              <div className="flex items-center justify-between gap-2">
                {compositionInput.badgeText && (
                  <span className="rounded px-2 py-0.5 text-[10px] font-semibold">
                    {compositionInput.badgeText}
                  </span>
                )}
                <span className="rounded px-2.5 py-1 text-[10px] font-semibold">
                  {compositionInput.callToAction}
                </span>
              </div>
            </div>
          )}

          {isRendering && (
            <div
              aria-live="polite"
              className="bg-background/70 absolute right-2 top-2 flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium shadow-xs backdrop-blur-xs"
            >
              <IconLoader2 className="size-3 animate-spin" />
              Rendering
            </div>
          )}
        </div>
      </div>

      {showMetaFooter && renderedDimensions && !displayError && (
        <p className="text-muted-foreground text-center text-[11px]">
          HTML5 Canvas rendered at {renderedDimensions.width} ×{" "}
          {renderedDimensions.height} px ({activeFormat.label})
        </p>
      )}

      {displayError && (
        <div
          role="alert"
          className="border-destructive/40 bg-destructive/10 text-destructive flex items-start gap-2 rounded-lg border p-3 text-xs"
        >
          <IconAlertCircle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">Composition Preview Notice</p>
            <p className="text-muted-foreground mt-0.5">{displayError}</p>
          </div>
        </div>
      )}
    </div>
  )
}
