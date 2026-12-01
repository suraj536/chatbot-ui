import React from "react"
import { act, render } from "@testing-library/react"
import { AdCanvasPreview } from "@/components/adcraft/ad-canvas-preview"
import { AdCompositionError, AdCompositionInput } from "@/types/adcraft"

const mockRenderAdCompositionToCanvas = jest.fn()

jest.mock("../../lib/adcraft/canvas-renderer", () => {
  const actual = jest.requireActual("../../lib/adcraft/canvas-renderer")
  return {
    ...actual,
    renderAdCompositionToCanvas: (...args: any[]) =>
      mockRenderAdCompositionToCanvas(...args)
  }
})

describe("Phase 5.5 Step 2 — AdCanvasPreview Accessibility & Responsive Framing", () => {
  const sampleDataUrl =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

  const baseInput: AdCompositionInput = {
    format: "square",
    backgroundImage: sampleDataUrl,
    productImage: sampleDataUrl,
    logoImage: sampleDataUrl,
    headline: "Crisp Studio Clarity",
    primaryText: "Reference-grade wireless headphones tuned for focus.",
    description: "Includes USB-C fast charging and carrying case.",
    badgeText: "20% OFF",
    callToAction: "Shop Now",
    styling: {
      textPlacement: "bottom",
      productPlacement: "center",
      primaryColor: "#000000",
      accentColor: "#FF4500",
      textColor: "light",
      showDescription: true,
      showBadge: true,
      showProduct: true,
      showLogo: true
    },
    outputFormat: "png",
    quality: 0.92
  }

  beforeEach(() => {
    jest.clearAllMocks()
    jest.useFakeTimers()
    mockRenderAdCompositionToCanvas.mockImplementation(
      async (input: AdCompositionInput) => ({
        canvas: document.createElement("canvas"),
        layout: {
          format: input.format,
          dimensions:
            input.format === "story"
              ? { width: 1080, height: 1920 }
              : input.format === "portrait"
                ? { width: 1080, height: 1350 }
                : input.format === "landscape"
                  ? { width: 1200, height: 628 }
                  : { width: 1080, height: 1080 },
          safeMargins: { top: 60, right: 60, bottom: 60, left: 60 },
          elements: {} as any,
          layerOrder: []
        }
      })
    )
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it("exposes composed ad copy, visuals, and layout via sr-only aria-describedby summary after render succeeds", async () => {
    const { getByTestId, rerender } = render(
      <AdCanvasPreview compositionInput={baseInput} />
    )

    await act(async () => {
      jest.advanceTimersByTime(60)
    })

    const canvas = getByTestId("ad-canvas-preview") as HTMLCanvasElement
    const srSummary = getByTestId("ad-canvas-sr-summary")
    expect(srSummary.className).toContain("sr-only")
    expect(canvas.getAttribute("aria-describedby")).toBe(srSummary.id)
    expect(srSummary.textContent).toContain("Square (1:1)")
    expect(srSummary.textContent).toContain("1080 by 1080 pixels")
    expect(srSummary.textContent).toContain("Headline: Crisp Studio Clarity.")
    expect(srSummary.textContent).toContain(
      "Primary text: Reference-grade wireless headphones tuned for focus."
    )
    expect(srSummary.textContent).toContain(
      "Description: Includes USB-C fast charging and carrying case."
    )
    expect(srSummary.textContent).toContain("Badge: 20% OFF.")
    expect(srSummary.textContent).toContain("Call to action: Shop Now.")
    expect(srSummary.textContent).toContain("product cutout")
    expect(srSummary.textContent).toContain("brand logo")
    expect(srSummary.textContent).toContain("bottom text placement")

    // Hidden optional layers are omitted from the screen-reader summary
    rerender(
      <AdCanvasPreview
        compositionInput={{
          ...baseInput,
          styling: {
            ...baseInput.styling,
            showDescription: false,
            showBadge: false,
            useSolidBackground: true,
            backgroundColor: "#112233",
            textPlacement: "top"
          }
        }}
      />
    )

    await act(async () => {
      jest.advanceTimersByTime(60)
    })

    const updatedSummary = getByTestId("ad-canvas-sr-summary").textContent || ""
    expect(updatedSummary).not.toContain("Description:")
    expect(updatedSummary).not.toContain("Badge:")
    expect(updatedSummary).toContain("solid #112233 background")
    expect(updatedSummary).toContain("top text placement")
  })

  it("keeps compact variation preview concise without duplicating full verbose summary nodes", async () => {
    const { getByTestId, queryByTestId } = render(
      <AdCanvasPreview
        compositionInput={baseInput}
        compact
        showMetaFooter={false}
        canvasTestId="compact-canvas"
      />
    )

    await act(async () => {
      jest.advanceTimersByTime(60)
    })

    const canvas = getByTestId("compact-canvas")
    expect(queryByTestId("ad-canvas-sr-summary")).toBeNull()
    expect(canvas.getAttribute("aria-describedby")).toBeNull()
    expect(canvas.getAttribute("aria-label")).toBe(
      "Variation canvas preview (1080 by 1080 pixels)"
    )
  })

  it("applies format-aware responsive width constraints and scrollable fallback summary for landscape", async () => {
    const { getByTestId, rerender } = render(
      <AdCanvasPreview compositionInput={{ ...baseInput, format: "story" }} />
    )
    const storyFrame = getByTestId("ad-canvas-aspect-frame")
    expect(storyFrame.className).toContain("aspect-[9/16]")
    expect(storyFrame.className).toContain("max-w-[250px]")
    expect(storyFrame.className).toContain("sm:max-w-[260px]")

    rerender(
      <AdCanvasPreview
        compositionInput={{ ...baseInput, format: "portrait" }}
      />
    )
    expect(getByTestId("ad-canvas-aspect-frame").className).toContain(
      "max-w-[320px]"
    )

    mockRenderAdCompositionToCanvas.mockRejectedValueOnce(
      new AdCompositionError(
        "Failed to acquire 2D rendering context",
        "CANVAS_CONTEXT_FAILED"
      )
    )
    rerender(
      <AdCanvasPreview
        compositionInput={{ ...baseInput, format: "landscape" }}
      />
    )

    expect(getByTestId("ad-canvas-aspect-frame").className).toContain(
      "max-w-[420px]"
    )

    await act(async () => {
      jest.advanceTimersByTime(60)
    })

    const fallback = getByTestId("ad-canvas-fallback-summary")
    expect(fallback.className).toContain("overflow-y-auto")
    expect(fallback.className).toContain("break-words")
  })

  it("clears stale canvas pixels when compositionInput becomes null or rendering fails", async () => {
    const clearRectMock = jest.fn()
    const origGetContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = jest.fn(
      () => ({ clearRect: clearRectMock }) as any
    )

    try {
      const { getByTestId, queryByTestId, rerender } = render(
        <AdCanvasPreview compositionInput={baseInput} />
      )

      const canvas = getByTestId("ad-canvas-preview") as HTMLCanvasElement
      canvas.width = 1080
      canvas.height = 1080

      await act(async () => {
        jest.advanceTimersByTime(60)
      })
      expect(queryByTestId("ad-canvas-sr-summary")).toBeTruthy()
      expect(clearRectMock).not.toHaveBeenCalled()

      // Null/incomplete input clears stale bitmap and hides previous summary
      rerender(
        <AdCanvasPreview
          compositionInput={null}
          compositionInputError="Headline is required."
        />
      )
      expect(clearRectMock).toHaveBeenCalledWith(0, 0, 1080, 1080)
      expect(queryByTestId("ad-canvas-sr-summary")).toBeNull()

      // Paint again successfully, then reject on a subsequent edit
      rerender(<AdCanvasPreview compositionInput={baseInput} />)
      await act(async () => {
        jest.advanceTimersByTime(60)
      })
      clearRectMock.mockClear()

      mockRenderAdCompositionToCanvas.mockRejectedValueOnce(
        new AdCompositionError("Headline overflows text bounds", "TEXT_OVERFLOW")
      )
      rerender(
        <AdCanvasPreview
          compositionInput={{ ...baseInput, headline: "Too Long Headline" }}
        />
      )

      await act(async () => {
        jest.advanceTimersByTime(60)
      })
      expect(clearRectMock).toHaveBeenCalledWith(0, 0, 1080, 1080)
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext
    }
  })

  it("uses polite status live announcements instead of assertive alerts during validation and hides nested live regions in compact mode", async () => {
    const { getByRole, queryByRole, rerender } = render(
      <AdCanvasPreview
        compositionInput={null}
        compositionInputError="Headline is required."
      />
    )

    const noticeStatus = getByRole("status")
    expect(noticeStatus.textContent).toContain("Headline is required.")
    expect(noticeStatus.getAttribute("aria-live")).toBe("polite")
    expect(noticeStatus.getAttribute("aria-atomic")).toBe("true")
    expect(queryByRole("alert")).toBeNull()

    // Compact cards inside interactive variation buttons omit live-region alerts
    rerender(
      <AdCanvasPreview
        compositionInput={null}
        compositionInputError="Headline is required."
        compact
      />
    )
    expect(queryByRole("status")).toBeNull()
    expect(queryByRole("alert")).toBeNull()
  })
})
