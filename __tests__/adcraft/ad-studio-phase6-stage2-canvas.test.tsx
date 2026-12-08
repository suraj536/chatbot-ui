import React from "react"
import { act, fireEvent, render, within } from "@testing-library/react"
import { AdStudio } from "@/components/adcraft/ad-studio"
import { AdCanvasPreview } from "@/components/adcraft/ad-canvas-preview"
import {
  AD_FORMATS,
  AdCompositionError,
  AdCompositionInput
} from "@/types/adcraft"

const mockRenderAdCompositionToCanvas = jest.fn()

jest.mock("../../lib/adcraft/canvas-renderer", () => {
  const actual = jest.requireActual("../../lib/adcraft/canvas-renderer")
  return {
    ...actual,
    renderAdCompositionToCanvas: (...args: any[]) =>
      mockRenderAdCompositionToCanvas(...args)
  }
})

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn()
  })
}))

const sampleDataUrl =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

const baseInput: AdCompositionInput = {
  format: "square",
  headline: "Stage 2 Studio Canvas Headline",
  primaryText: "Centered live HTML5 Canvas creative workspace.",
  description: "Light-mode studio framing with crisp shadows.",
  badgeText: "NEW",
  callToAction: "Shop Now",
  backgroundImage: sampleDataUrl,
  productImage: sampleDataUrl,
  styling: {
    textColor: "light",
    primaryColor: "#202633",
    accentColor: "#C49A52",
    ctaTextColor: "#202633",
    overlayOpacity: 0.35,
    fontScale: 1,
    textPlacement: "bottom",
    productPlacement: "center"
  },
  outputFormat: "png",
  quality: 0.92
}

describe("Phase 6 Stage 2 — Central Creative Canvas Experience", () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
    mockRenderAdCompositionToCanvas.mockResolvedValue({
      canvas: document.createElement("canvas"),
      layout: {
        format: "square",
        dimensions: { width: 1080, height: 1080 },
        safeMargins: { top: 60, right: 60, bottom: 60, left: 60 },
        elements: {} as any,
        layerOrder: []
      }
    })
    global.fetch = jest.fn().mockImplementation(async (input: any) => {
      const url = typeof input === "string" ? input : input?.url || ""
      if (url.includes("/api/adcraft/generate-copy")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              copy: {
                headline: "Canvas Stage Headline",
                primaryText: "Crisp daylight product spotlight.",
                description: "Balanced layout metrics",
                callToAction: "Shop Now",
                visualDirection: "Minimal stone pedestal",
                backgroundPrompt: "Warm daylight architectural surface",
                suggestedLayout: {
                  textPlacement: "bottom",
                  productPlacement: "center"
                }
              },
              metadata: {
                provider: "cloudflare",
                model: "@cf/meta/llama-3.1-8b-instruct-fp8",
                generatedAt: "2026-12-07T08:00:00Z"
              }
            }
          })
        } as any
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            image: {
              base64: sampleDataUrl.split(",")[1],
              dataUrl: sampleDataUrl,
              format: "png",
              aspectRatio: "1:1",
              finishReason: "SUCCESS",
              width: 1080,
              height: 1080
            },
            format: AD_FORMATS.square,
            metadata: {
              provider: "stability",
              model: "stability-image-ultra",
              generatedAt: "2026-12-07T08:00:00Z",
              promptLength: 37
            }
          }
        })
      } as any
    }) as any
  })

  afterEach(() => {
    jest.useRealTimers()
    global.fetch = originalFetch
  })

  it("allocates balanced container-aware space to Central Canvas, presents clear blueprint readiness states, and avoids fake canvas toolbar controls", () => {
    const studio = render(<AdStudio workspaceId="ws-stage2" />)
    const canvasMain = studio.getByRole("main", {
      name: "Creative artboard preview"
    })

    expect(canvasMain.className).toContain("min-w-0")
    expect(canvasMain.parentElement?.className).toContain("ad-editor-split")

    expect(
      within(canvasMain).getByText("Pre-render structural blueprint")
    ).toBeTruthy()
    expect(within(canvasMain).getByText("Asset Slot")).toBeTruthy()
    expect(within(canvasMain).getByText("Backdrop Pending")).toBeTruthy()

    const blueprintFrame = studio.getByTestId("studio-blueprint-frame")
    expect(blueprintFrame.className).toContain("bg-card")
    expect(blueprintFrame.className).toContain("shadow-elevated")

    // Zero placeholder/fake zoom/drag controls
    expect(
      within(canvasMain).queryByRole("button", { name: /zoom|pan|fit/i })
    ).toBeNull()
  })

  it("renders non-intrusive empty canvas state when compositionInput is null without error, then transitions to live pixel render and clears empty state", async () => {
    jest.useFakeTimers()

    const { getByTestId, queryByTestId, queryByRole, rerender } = render(
      <AdCanvasPreview compositionInput={null} />
    )

    expect(getByTestId("ad-canvas-preview")).toBeTruthy()
    expect(getByTestId("ad-canvas-empty-state")).toBeTruthy()
    expect(
      getByTestId("ad-canvas-empty-state").textContent
    ).toContain("Canvas ready for composition")
    // Does not create spurious status/alert announcements for empty waiting state
    expect(queryByRole("status")).toBeNull()
    expect(queryByRole("alert")).toBeNull()

    rerender(<AdCanvasPreview compositionInput={baseInput} />)
    await act(async () => {
      jest.advanceTimersByTime(60)
    })

    expect(queryByTestId("ad-canvas-empty-state")).toBeNull()
    expect(mockRenderAdCompositionToCanvas).toHaveBeenCalledTimes(1)
    expect(getByTestId("ad-canvas-sr-summary")).toBeTruthy()
  })

  it("renders elevated artboard frame, light-mode fallback pills, and polite render error notices cleanly", async () => {
    jest.useFakeTimers()

    mockRenderAdCompositionToCanvas.mockRejectedValueOnce(
      new AdCompositionError(
        "Failed to acquire 2D rendering context",
        "CANVAS_CONTEXT_FAILED"
      )
    )

    const { getByTestId, getByRole, rerender } = render(
      <AdCanvasPreview compositionInput={baseInput} />
    )

    const aspectFrame = getByTestId("ad-canvas-aspect-frame")
    expect(aspectFrame.className).toContain("bg-card")
    expect(aspectFrame.className).toContain("shadow-surface")

    await act(async () => {
      jest.advanceTimersByTime(60)
    })

    const fallback = getByTestId("ad-canvas-fallback-summary")
    expect(fallback.textContent).toContain("NEW")
    expect(fallback.textContent).toContain("Shop Now")

    mockRenderAdCompositionToCanvas.mockRejectedValueOnce(
      new AdCompositionError("Copy overflow detected", "TEXT_OVERFLOW")
    )
    rerender(
      <AdCanvasPreview
        compositionInput={{ ...baseInput, headline: "Updated Overflow Headline" }}
      />
    )
    await act(async () => {
      jest.advanceTimersByTime(60)
    })

    const status = getByRole("status")
    expect(status.textContent).toContain("Composition Preview Notice")
    expect(status.textContent).toContain("Copy overflow detected")
  })

  it("transitions from Steps 1-3 Layout Blueprint to single Step 4 Live Canvas instance and preserves mobile preview collapse toggle", async () => {
    const studio = render(<AdStudio workspaceId="ws-stage2" />)
    const canvasMain = studio.getByRole("main", {
      name: "Creative artboard preview"
    })

    // Fill Step 1 and advance cleanly to Step 4
    fireEvent.change(studio.getByLabelText(/Product Name/i), {
      target: { value: "Luminor Lamp" }
    })
    fireEvent.change(studio.getByLabelText(/Product Description/i), {
      target: { value: "Brushed anodized desk luminaire with smooth daylight." }
    })
    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Copy Generation/i })
    )
    await act(async () => {
      fireEvent.click(
        studio.getByRole("button", {
          name: /Generate Ad Copy with Cloudflare AI/i
        })
      )
    })
    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Background Generation/i })
    )
    await act(async () => {
      fireEvent.click(
        studio.getByRole("button", {
          name: /Generate Background with Stability AI/i
        })
      )
    })
    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Composition & Export/i })
    )

    expect(within(canvasMain).getByText("Live Canvas Composition")).toBeTruthy()
    expect(within(canvasMain).getByText("Live Canvas")).toBeTruthy()
    expect(studio.getAllByTestId("ad-canvas-preview")).toHaveLength(1)

    const collapseBtn = within(canvasMain).getByRole("button", {
      name: /Hide preview/i
    })
    fireEvent.click(collapseBtn)
    expect(collapseBtn.getAttribute("aria-expanded")).toBe("false")
    expect(
      document
        .getElementById(collapseBtn.getAttribute("aria-controls")!)
        ?.getAttribute("data-collapsed")
    ).toBe("true")
  })
})
