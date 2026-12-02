import { renderHook, act, render, fireEvent } from "@testing-library/react"
import React from "react"
import {
  useAdStudio,
  initialStudioConfig,
  initialAsset,
  initialEditableCopy
} from "@/lib/adcraft/use-ad-studio"
import {
  buildAdCompositionInput,
  buildAdExportFileName,
  deriveReadableCtaTextColor,
  getCompositionContrastWarning,
  resolveInitialCompositionStyling
} from "@/lib/adcraft/composition-helpers"
import { AdStudioComposeStep } from "@/components/adcraft/ad-studio-compose-step"
import { AdCanvasPreview } from "@/components/adcraft/ad-canvas-preview"
import { AdStudio } from "@/components/adcraft/ad-studio"
import { AdCompositionError, GeneratedAdCopy } from "@/types/adcraft"

const mockRenderAdCompositionToCanvas = jest.fn()
const mockRenderAdComposition = jest.fn()

jest.mock("../../lib/adcraft/canvas-renderer", () => {
  const actual = jest.requireActual("../../lib/adcraft/canvas-renderer")
  return {
    ...actual,
    renderAdCompositionToCanvas: (...args: any[]) =>
      mockRenderAdCompositionToCanvas(...args),
    renderAdComposition: (...args: any[]) => mockRenderAdComposition(...args)
  }
})

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: jest.fn()
  })
}))

describe("Checkpoint 4.1 — Advertisement Editing, Creative Refinement, Preview & Export", () => {
  const sampleDataUrl =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

  const mockCopy: GeneratedAdCopy = {
    headline: "Original AI Headline",
    primaryText:
      "Original AI body copy crafted from verified product features.",
    description: "Original AI supporting subtext.",
    callToAction: "Shop Now",
    visualDirection: "Centered matte black headphones on sunlit slate.",
    backgroundPrompt:
      "Minimalist sunlit slate studio pedestal with clean open space, no text",
    suggestedLayout: {
      textPlacement: "bottom",
      productPlacement: "floating",
      colorPaletteSuggestion: ["#2563EB", "#0F172A"]
    },
    headlineAlternatives: [
      "Studio Sound Reinvented",
      "Pure Fidelity Anywhere"
    ],
    copyAlternatives: [
      "Experience 40-hour wireless ANC built for focus."
    ]
  }

  const baseBackgroundItem = {
    id: "bg-1",
    visual: {
      base64: "mockBase64",
      dataUrl: sampleDataUrl,
      format: "webp" as const,
      aspectRatio: "1:1",
      finishReason: "SUCCESS",
      width: 1024,
      height: 1024
    },
    promptUsed: mockCopy.backgroundPrompt,
    negativePromptUsed: "",
    formatUsed: "square" as const,
    providerUsed: "cloudflare" as const,
    modelUsed: "@cf/black-forest-labs/flux-2-klein-9b" as const,
    width: 1080,
    height: 1080,
    aspectRatio: "1:1",
    stabilityAspectRatio: "1:1",
    generatedAt: "2026-11-30T10:00:00Z"
  }

  afterEach(() => {
    jest.restoreAllMocks()
    mockRenderAdCompositionToCanvas.mockReset()
    mockRenderAdComposition.mockReset()
    jest.useRealTimers()
  })

  // =========================================================================
  // 1. PURE COMPOSITION HELPERS
  // =========================================================================
  describe("Composition Helpers & Validation", () => {
    it("derives readable CTA text colors and warns on low contrast pairs", () => {
      expect(deriveReadableCtaTextColor("#FFFFFF")).toBe("#111827")
      expect(deriveReadableCtaTextColor("#111827")).toBe("#FFFFFF")

      const lowCtaWarning = getCompositionContrastWarning({
        textPlacement: "bottom",
        productPlacement: "center",
        primaryColor: "#000000",
        accentColor: "#FFFFFF",
        textColor: "light",
        ctaTextColor: "#F8FAFC"
      })
      expect(lowCtaWarning).toContain("low contrast")

      const goodContrast = getCompositionContrastWarning({
        textPlacement: "bottom",
        productPlacement: "center",
        primaryColor: "#000000",
        accentColor: "#2563EB",
        textColor: "light",
        ctaTextColor: "#FFFFFF"
      })
      expect(goodContrast).toBeNull()
    })

    it("initializes styling from AI suggested layout and builds validated AdCompositionInput + filenames", () => {
      const initial = resolveInitialCompositionStyling(mockCopy)
      expect(initial.productPlacement).toBe("floating")
      expect(initial.textPlacement).toBe("bottom")
      expect(initial.accentColor).toBe("#2563EB")
      expect(initial.ctaTextColor).toBe("#FFFFFF")

      const built = buildAdCompositionInput({
        config: {
          format: "story",
          productName: "AeroGlide Runner X!",
          brandName: "AeroSport",
          price: "$149",
          offer: "Free Shipping",
          callToAction: "Shop"
        },
        editableCopy: {
          headline: mockCopy.headline,
          primaryText: mockCopy.primaryText,
          description: mockCopy.description,
          callToAction: mockCopy.callToAction,
          backgroundPrompt: mockCopy.backgroundPrompt
        },
        badgeText: "FLASH $129",
        selectedBackground: baseBackgroundItem,
        styling: initial,
        outputFormat: "jpeg",
        quality: 0.85
      })

      expect(built.error).toBeNull()
      expect(built.input?.badgeText).toBe("FLASH $129")
      expect(built.input?.outputFormat).toBe("jpeg")
      expect(built.input?.quality).toBe(0.85)

      expect(
        buildAdExportFileName("AeroGlide Runner X!", "story", { width: 1080, height: 1920 }, "jpeg")
      ).toBe("aeroglide-runner-x-story-1080x1920.jpg")
    })
  })

  // =========================================================================
  // 2. HOOK EDITING, STATE PRESERVATION & EXPORT
  // =========================================================================
  describe("useAdStudio Step 4 Editing, Preservation & Export", () => {
    const createReadyStep4State = () => ({
      currentStep: 4,
      config: {
        ...initialStudioConfig,
        productName: "Lumina Studio ANC",
        productDescription: "Wireless over-ear studio headphones with 40-hour battery.",
        price: "$199",
        offer: "20% OFF",
        format: "square" as const
      },
      productImage: {
        ...initialAsset,
        dataUrl: sampleDataUrl,
        name: "product.png",
        size: 1200
      },
      logoImage: {
        ...initialAsset,
        dataUrl: sampleDataUrl,
        name: "logo.png",
        size: 800
      },
      generatedCopy: mockCopy,
      editableCopy: {
        headline: mockCopy.headline,
        primaryText: mockCopy.primaryText,
        description: mockCopy.description,
        callToAction: mockCopy.callToAction,
        backgroundPrompt: mockCopy.backgroundPrompt
      },
      generatedBackgrounds: [baseBackgroundItem],
      selectedBackgroundId: baseBackgroundItem.id
    })

    it("edits text, badge, layout, spacing, and colors live without calling AI APIs and restores generated copy cleanly", () => {
      const originalFetch = global.fetch
      const fetchSpy = jest.fn()
      global.fetch = fetchSpy as any

      try {
        const { result } = renderHook(() => useAdStudio(createReadyStep4State()))

      expect(result.current.editableBadgeText).toBe("$199 • 20% OFF")
      expect(result.current.compositionStyling.productPlacement).toBe("floating")
      expect(result.current.compositionStyling.accentColor).toBe("#2563EB")

      act(() => {
        result.current.handleCopyFieldChange("headline", "Refined Custom Headline")
        result.current.handleCopyFieldChange("primaryText", "Refined custom body copy for export.")
        result.current.handleCopyFieldChange("description", "Edited feature callout")
        result.current.handleCopyFieldChange("callToAction", "Claim Deal")
        result.current.handleEditableBadgeTextChange("SAVE 30% TODAY")
        result.current.handleCompositionStyleChange("textPlacement", "top")
        result.current.handleCompositionStyleChange("textAlign", "center")
        result.current.handleCompositionStyleChange("productPlacement", "bottom")
        result.current.handleCompositionStyleChange("productScale", 0.8)
        result.current.handleCompositionStyleChange("spacing", "relaxed")
        result.current.handleCompositionStyleChange("fontScale", 1.1)
        result.current.handleCompositionStylePatch({
          accentColor: "#16A34A",
          ctaTextColor: "#111827",
          customTextColor: "#F8FAFC",
          primaryColor: "#0F172A",
          overlayOpacity: 0.7,
          backgroundColor: "#1E293B",
          useSolidBackground: true
        })
      })

      // Live composition input reflects every edit immediately
      expect(result.current.compositionInput?.headline).toBe("Refined Custom Headline")
      expect(result.current.compositionInput?.primaryText).toBe("Refined custom body copy for export.")
      expect(result.current.compositionInput?.description).toBe("Edited feature callout")
      expect(result.current.compositionInput?.callToAction).toBe("Claim Deal")
      expect(result.current.compositionInput?.badgeText).toBe("SAVE 30% TODAY")
      expect(result.current.compositionInput?.styling).toEqual(
        expect.objectContaining({
          textPlacement: "top",
          textAlign: "center",
          productPlacement: "bottom",
          productScale: 0.8,
          spacing: "relaxed",
          fontScale: 1.1,
          accentColor: "#16A34A",
          ctaTextColor: "#111827",
          customTextColor: "#F8FAFC",
          primaryColor: "#0F172A",
          overlayOpacity: 0.7,
          backgroundColor: "#1E293B",
          useSolidBackground: true
        })
      )
      // Background & copy staleness unaffected
      expect(result.current.isCopyStale).toBe(false)
      expect(result.current.isVisualStale).toBe(false)
      expect(fetchSpy).not.toHaveBeenCalled()

      // Navigate Step 4 -> 3 -> 2 -> 1 -> 2 -> 3 -> 4 and verify all edits & assets are preserved
      act(() => {
        result.current.handlePrevStep()
        result.current.handlePrevStep()
        result.current.handlePrevStep()
      })
      expect(result.current.currentStep).toBe(1)

      act(() => {
        result.current.goToStep(4)
      })
      expect(result.current.currentStep).toBe(4)
      expect(result.current.compositionInput?.headline).toBe("Refined Custom Headline")
      expect(result.current.compositionInput?.badgeText).toBe("SAVE 30% TODAY")
      expect(result.current.compositionInput?.styling.textPlacement).toBe("top")
      expect(result.current.compositionInput?.styling.useSolidBackground).toBe(true)
      expect(result.current.productImage.dataUrl).toBe(sampleDataUrl)
      expect(result.current.selectedBackground?.id).toBe("bg-1")

      // Restore AI copy without overwriting layout/styling or triggering AI calls
      act(() => {
        result.current.handleRestoreCopyFromGenerated()
      })
      expect(result.current.editableCopy.headline).toBe(mockCopy.headline)
      expect(result.current.editableCopy.callToAction).toBe(mockCopy.callToAction)
      expect(result.current.editableBadgeText).toBe("$199 • 20% OFF")
      expect(result.current.compositionStyling.accentColor).toBe("#16A34A")

      // Reset layout & styling restores AI defaults while keeping text intact
      act(() => {
        result.current.handleResetCompositionStyling()
      })
      expect(result.current.compositionStyling.accentColor).toBe("#2563EB")
      expect(result.current.compositionStyling.productPlacement).toBe("floating")

      // Full studio reset clears everything cleanly
      act(() => {
        result.current.reset()
      })
      expect(result.current.currentStep).toBe(1)
      expect(result.current.generatedCopy).toBeNull()
      expect(result.current.selectedBackground).toBeNull()
      expect(result.current.editableCopy).toEqual(initialEditableCopy)
      expect(result.current.lastExportResult).toBeNull()
      } finally {
        global.fetch = originalFetch
      }
    })

    it("exports the exact edited composition, triggers browser download, and handles export errors safely", async () => {
      mockRenderAdComposition.mockResolvedValue({
        blob: new Blob(["rendered-png"], { type: "image/jpeg" }),
        dimensions: { width: 1080, height: 1080 },
        format: "square",
        mimeType: "image/jpeg",
        renderedAt: "2026-11-30T10:15:00Z"
      })

      const originalCreateObjectURL = URL.createObjectURL
      const originalRevokeObjectURL = URL.revokeObjectURL
      const createUrlMock = jest.fn(() => "blob:http://localhost/edited-ad")
      const revokeUrlMock = jest.fn()
      URL.createObjectURL = createUrlMock
      URL.revokeObjectURL = revokeUrlMock
      const clickSpy = jest
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => {})

      try {
        jest.useFakeTimers()
        const { result, unmount } = renderHook(() =>
          useAdStudio(createReadyStep4State())
        )

        act(() => {
          result.current.handleCopyFieldChange("headline", "Exported Edited Title")
          result.current.handleEditableBadgeTextChange("VIP ACCESS")
          result.current.handleCompositionStyleChange("accentColor", "#DC2626")
          result.current.handleExportFormatChange("jpeg")
          result.current.handleExportQualityChange(0.86)
        })

        let exported = false
        await act(async () => {
          exported = await result.current.handleExportAd()
        })

        expect(exported).toBe(true)
        expect(mockRenderAdComposition).toHaveBeenCalledWith(
          expect.objectContaining({
            headline: "Exported Edited Title",
            badgeText: "VIP ACCESS",
            outputFormat: "jpeg",
            quality: 0.86,
            styling: expect.objectContaining({
              accentColor: "#DC2626"
            })
          })
        )
        expect(createUrlMock).toHaveBeenCalledTimes(1)
        expect(clickSpy).toHaveBeenCalledTimes(1)
        expect(result.current.lastExportResult).toEqual(
          expect.objectContaining({
            format: "jpeg",
            dimensions: { width: 1080, height: 1080 },
            fileName: "lumina-studio-anc-square-1080x1080.jpg"
          })
        )
        expect(result.current.exportError).toBeNull()

        // Revoke runs after delay without leaking on unmount
        await act(async () => {
          jest.advanceTimersByTime(1000)
        })
        expect(revokeUrlMock).toHaveBeenCalledWith("blob:http://localhost/edited-ad")

        // Export error (e.g. overflow) surfaces cleanly without crashing
        mockRenderAdComposition.mockRejectedValueOnce(
          new AdCompositionError(
            "Advertising text overflow: 'Headline' cannot fit within allowed space",
            "TEXT_OVERFLOW"
          )
        )
        let failed = true
        await act(async () => {
          failed = await result.current.handleExportAd()
        })
        expect(failed).toBe(false)
        expect(result.current.exportError).toContain("Headline")
        expect(result.current.isExporting).toBe(false)

        unmount()
      } finally {
        URL.createObjectURL = originalCreateObjectURL
        URL.revokeObjectURL = originalRevokeObjectURL
        clickSpy.mockRestore()
      }
    })
  })

  // =========================================================================
  // 3. UI COMPONENTS: AdCanvasPreview, AdStudioComposeStep & AdStudio
  // =========================================================================
  describe("AdCanvasPreview & AdStudioComposeStep UI", () => {
    it("updates live canvas preview on input edits and surfaces canvas overflow errors safely", async () => {
      jest.useFakeTimers()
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

      const built1 = buildAdCompositionInput({
        config: {
          format: "square",
          productName: "Aura",
          brandName: "AuraAudio",
          price: "$199",
          offer: "",
          callToAction: "Shop Now"
        },
        editableCopy: {
          ...mockCopy
        },
        selectedBackground: baseBackgroundItem
      })

      const { rerender, getByText } = render(
        React.createElement(AdCanvasPreview, {
          compositionInput: built1.input
        })
      )

      await act(async () => {
        jest.advanceTimersByTime(60)
      })
      expect(mockRenderAdCompositionToCanvas).toHaveBeenCalledTimes(1)
      expect(
        getByText(/HTML5 Canvas rendered at 1080 × 1080 px/)
      ).toBeTruthy()

      mockRenderAdCompositionToCanvas.mockRejectedValueOnce(
        new AdCompositionError(
          "Advertising text overflow: 'Headline' cannot fit within allowed space",
          "TEXT_OVERFLOW"
        )
      )

      const built2 = buildAdCompositionInput({
        config: {
          format: "square",
          productName: "Aura",
          brandName: "AuraAudio",
          price: "$199",
          offer: "",
          callToAction: "Shop Now"
        },
        editableCopy: {
          ...mockCopy,
          headline: "Edited Headline For Re-Render"
        },
        selectedBackground: baseBackgroundItem
      })

      rerender(
        React.createElement(AdCanvasPreview, {
          compositionInput: built2.input
        })
      )

      await act(async () => {
        jest.advanceTimersByTime(60)
      })

      expect(mockRenderAdCompositionToCanvas).toHaveBeenCalledTimes(2)
      expect(getByText("Composition Preview Notice")).toBeTruthy()
      expect(getByText(/'Headline' cannot fit within allowed space/)).toBeTruthy()
    })

    it("renders all Step 4 text, layout, appearance, and export controls cleanly and triggers handlers", () => {
      const onCopyFieldChange = jest.fn()
      const onEditableBadgeTextChange = jest.fn()
      const onStyleChange = jest.fn()
      const onStylePatch = jest.fn()
      const onExportFormatChange = jest.fn()
      const onExportAd = jest.fn().mockResolvedValue(true)

      const built = buildAdCompositionInput({
        config: {
          format: "square",
          productName: "Lumina",
          brandName: "Lumina Audio",
          price: "$199",
          offer: "20% OFF",
          callToAction: "Shop Now"
        },
        editableCopy: { ...mockCopy },
        productImage: { dataUrl: sampleDataUrl },
        selectedBackground: baseBackgroundItem,
        styling: {
          accentColor: "#FFFFFF",
          ctaTextColor: "#F8FAFC",
          textPlacement: "bottom",
          productPlacement: "center"
        }
      })

      const { getByLabelText, getByText } = render(
        React.createElement(AdStudioComposeStep, {
          config: {
            ...initialStudioConfig,
            productName: "Lumina",
            price: "$199",
            offer: "20% OFF"
          },
          generatedCopy: mockCopy,
          editableCopy: { ...mockCopy },
          editableBadgeText: "$199 • 20% OFF",
          productImage: {
            ...initialAsset,
            dataUrl: sampleDataUrl,
            name: "product.png",
            size: 100
          },
          logoImage: initialAsset,
          compositionStyling: {
            textPlacement: "bottom",
            productPlacement: "center",
            primaryColor: "#000000",
            accentColor: "#FFFFFF",
            textColor: "light",
            ctaTextColor: "#F8FAFC"
          },
          compositionInput: built.input,
          compositionInputError: null,
          exportFormat: "png",
          exportQuality: 0.92,
          isExporting: false,
          exportError: null,
          lastExportResult: null,
          showInlinePreview: false,
          onCopyFieldChange,
          onEditableBadgeTextChange,
          onStyleChange,
          onStylePatch,
          onRestoreCopyFromGenerated: jest.fn(),
          onResetCompositionStyling: jest.fn(),
          onExportFormatChange,
          onExportQualityChange: jest.fn(),
          onExportAd,
          onPrevStep: jest.fn()
        })
      )

      // Low contrast warning shown when white CTA text sits on white accent
      expect(getByText(/low contrast/i)).toBeTruthy()

      fireEvent.change(getByLabelText(/Headline/i), {
        target: { value: "Edited Headline Here" }
      })
      expect(onCopyFieldChange).toHaveBeenCalledWith(
        "headline",
        "Edited Headline Here"
      )

      fireEvent.change(getByLabelText("Promotional Badge Text"), {
        target: { value: "LIMITED 50% OFF" }
      })
      expect(onEditableBadgeTextChange).toHaveBeenCalledWith("LIMITED 50% OFF")

      fireEvent.click(getByText("Top Stack"))
      expect(onStyleChange).toHaveBeenCalledWith("textPlacement", "top")

      fireEvent.change(getByLabelText("Text Alignment"), {
        target: { value: "center" }
      })
      expect(onStyleChange).toHaveBeenCalledWith("textAlign", "center")

      fireEvent.click(getByText("Compact"))
      expect(onStyleChange).toHaveBeenCalledWith("spacing", "compact")

      fireEvent.change(getByLabelText("Product Size"), {
        target: { value: "0.75" }
      })
      expect(onStyleChange).toHaveBeenCalledWith("productScale", 0.75)

      fireEvent.click(getByLabelText("Select accent color Royal Blue (#2563EB)"))
      expect(onStylePatch).toHaveBeenCalledWith({
        accentColor: "#2563EB",
        ctaTextColor: "#FFFFFF"
      })

      fireEvent.change(getByLabelText("Export Image Format"), {
        target: { value: "webp" }
      })
      expect(onExportFormatChange).toHaveBeenCalledWith("webp")

      fireEvent.click(getByText("Export & Download Advertisement"))
      expect(onExportAd).toHaveBeenCalledTimes(1)
    })

    it("replaces Step 4 milestone placeholder in AdStudio stepper cleanly and connects live Canvas preview + editing across Step 3 -> Step 4 -> Step 3", async () => {
      const originalFetch = global.fetch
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

      global.fetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              copy: mockCopy,
              platform: "instagram",
              format: { name: "square", label: "Square (1:1)", width: 1080, height: 1080, aspectRatio: "1:1" },
              metadata: {
                provider: "cloudflare",
                model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
                source: "ai",
                generatedAt: "2026-11-30T10:00:00Z",
                productName: "Lumina Studio"
              }
            }
          })
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              image: baseBackgroundItem.visual,
              format: {
                name: "square",
                label: "Square (1:1)",
                width: 1080,
                height: 1080,
                aspectRatio: "1:1",
                stabilityAspectRatio: "1:1"
              },
              metadata: {
                provider: "stability",
                model: "stability-image-ultra",
                generatedAt: "2026-11-30T10:01:00Z",
                promptLength: mockCopy.backgroundPrompt.length
              }
            }
          })
        }) as any

      try {
        const {
          queryByText,
          getByRole,
          getAllByRole,
          getByLabelText,
          getByText,
          getByTestId
        } = render(React.createElement(AdStudio, { workspaceId: "ws-123" }))

        expect(
          getByRole("button", { name: /Step 4: Composition & Export/i })
        ).toBeTruthy()
        expect(queryByText("Upcoming Milestone")).toBeNull()
        expect(queryByText("Phase A4.4")).toBeNull()

        // Complete Step 1 -> Step 2
        fireEvent.change(getByLabelText(/Product Name/i), {
          target: { value: "Lumina Studio" }
        })
        fireEvent.change(
          document.querySelector('textarea[placeholder*="key benefits"]')!,
          { target: { value: "High-fidelity acoustic wireless ANC headphones." } }
        )
        fireEvent.click(
          getByRole("button", { name: /Continue to Copy Generation/i })
        )

        // Generate Copy in Step 2 -> automatically moves to Step 2 review
        await act(async () => {
          fireEvent.click(
            getByRole("button", { name: /Generate Ad Copy with Cloudflare AI/i })
          )
        })

        // Advance Step 2 -> Step 3
        fireEvent.click(
          getByRole("button", { name: /Continue to Background Generation/i })
        )

        // Generate Visual in Step 3
        await act(async () => {
          fireEvent.click(
            getByRole("button", { name: /Generate Background with Stability AI/i })
          )
        })

        // Advance Step 3 -> Step 4
        fireEvent.click(
          getByRole("button", { name: /Continue to Composition & Export/i })
        )

        expect(getByText("Edit, Refine & Export Advertisement")).toBeTruthy()
        expect(getByText("Live Canvas Composition")).toBeTruthy()
        expect(getByTestId("ad-canvas-preview")).toBeTruthy()

        // Edit Headline in Step 4 and verify no extra fetch calls happen
        fireEvent.change(getByLabelText(/Headline/i), {
          target: { value: "Studio Edited Final Title" }
        })

        await act(async () => {
          await new Promise(resolve => setTimeout(resolve, 75))
        })
        expect(mockRenderAdCompositionToCanvas).toHaveBeenCalled()
        expect(global.fetch).toHaveBeenCalledTimes(2)

        // Go back to Step 3 and return to Step 4 -> edited headline is preserved
        fireEvent.click(
          getAllByRole("button", { name: /Back to Background Generation/i })[0]
        )
        fireEvent.click(
          getByRole("button", { name: /Continue to Composition & Export/i })
        )
        expect(
          (getByLabelText(/Headline/i) as HTMLInputElement).value
        ).toBe("Studio Edited Final Title")
      } finally {
        global.fetch = originalFetch
      }
    })

    it("keeps Step 4 sr-only radio inputs contained inside relative labels and resets Studio scroll container on step changes", async () => {
      const built = buildAdCompositionInput({
        config: {
          ...initialStudioConfig,
          productName: "Lumina",
          price: "$199",
          offer: "20% OFF"
        },
        editableCopy: { ...mockCopy },
        badgeText: "$199 • 20% OFF",
        productImage: { dataUrl: sampleDataUrl },
        selectedBackground: baseBackgroundItem,
        styling: {
          textPlacement: "bottom",
          productPlacement: "center"
        }
      })

      const { container } = render(
        React.createElement(AdStudioComposeStep, {
          config: {
            ...initialStudioConfig,
            productName: "Lumina",
            price: "$199",
            offer: "20% OFF"
          },
          generatedCopy: mockCopy,
          editableCopy: { ...mockCopy },
          editableBadgeText: "$199 • 20% OFF",
          productImage: {
            ...initialAsset,
            dataUrl: sampleDataUrl,
            name: "product.png",
            size: 100
          },
          logoImage: initialAsset,
          compositionStyling: {
            textPlacement: "bottom",
            productPlacement: "center",
            primaryColor: "#000000",
            accentColor: "#FFFFFF",
            textColor: "light",
            ctaTextColor: "#F8FAFC"
          },
          compositionInput: built.input,
          compositionInputError: null,
          exportFormat: "png",
          exportQuality: 0.92,
          isExporting: false,
          exportError: null,
          lastExportResult: null,
          showInlinePreview: false,
          onCopyFieldChange: jest.fn(),
          onEditableBadgeTextChange: jest.fn(),
          onStyleChange: jest.fn(),
          onStylePatch: jest.fn(),
          onRestoreCopyFromGenerated: jest.fn(),
          onResetCompositionStyling: jest.fn(),
          onExportFormatChange: jest.fn(),
          onExportQualityChange: jest.fn(),
          onExportAd: jest.fn(),
          onPrevStep: jest.fn()
        })
      )

      const srInputs = Array.from(container.querySelectorAll("input.sr-only"))
      expect(srInputs.length).toBeGreaterThanOrEqual(12)
      srInputs.forEach(inputEl => {
        const parentLabel = inputEl.closest("label")
        expect(parentLabel).toBeTruthy()
        expect(parentLabel!.className).toContain("relative")
      })

      const originalFetch = global.fetch
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: { copy: mockCopy }
          })
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              image: baseBackgroundItem.visual,
              format: {
                name: "square",
                label: "Square (1:1)",
                width: 1080,
                height: 1080,
                aspectRatio: "1:1",
                stabilityAspectRatio: "1:1"
              },
              metadata: {
                provider: "stability",
                model: "stability-image-ultra",
                generatedAt: "2026-12-01T08:00:00Z",
                promptLength: mockCopy.backgroundPrompt.length
              }
            }
          })
        }) as any

      try {
        const studio = render(React.createElement(AdStudio, { workspaceId: "ws-123" }))
        const scrollContainer = studio.getByTestId("ad-studio-scroll-container")
        expect(scrollContainer.className).toContain("relative")
        expect(scrollContainer.className).toContain("min-h-0")
        expect(scrollContainer.className).toContain("overflow-y-auto")
        expect(scrollContainer.className).toContain("overflow-x-hidden")

        fireEvent.change(studio.getByLabelText(/Product Name/i), {
          target: { value: "Lumina Studio" }
        })
        fireEvent.change(
          studio.container.querySelector('textarea[placeholder*="key benefits"]')!,
          { target: { value: "High-fidelity acoustic wireless ANC headphones." } }
        )
        fireEvent.click(
          studio.getByRole("button", { name: /Continue to Copy Generation/i })
        )
        await act(async () => {
          fireEvent.click(
            studio.getByRole("button", { name: /Generate Ad Copy with Cloudflare AI/i })
          )
        })
        fireEvent.click(
          studio.getByRole("button", { name: /Continue to Background Generation/i })
        )
        await act(async () => {
          fireEvent.click(
            studio.getByRole("button", { name: /Generate Background with Stability AI/i })
          )
        })

        // Simulate scrolled Step 3 position before advancing into Step 4
        scrollContainer.scrollTop = 420
        fireEvent.click(
          studio.getByRole("button", { name: /Continue to Composition & Export/i })
        )
        expect(scrollContainer.scrollTop).toBe(0)

        // Intra-Step-4 edits must preserve user scroll position
        scrollContainer.scrollTop = 640
        fireEvent.change(studio.getByLabelText(/Headline/i), {
          target: { value: "Preserve My Scroll Position" }
        })
        expect(scrollContainer.scrollTop).toBe(640)
      } finally {
        global.fetch = originalFetch
      }
    })

    it("Phase 5.4 — prevents stale post-reset downloads and immediately revokes pending export Blob URLs on reset() and unmount", async () => {
      jest.useFakeTimers()
      const createUrlMock = jest.fn(() => "blob:http://localhost/phase54-ad")
      const revokeUrlMock = jest.fn()
      const originalCreateUrl = URL.createObjectURL
      const originalRevokeUrl = URL.revokeObjectURL
      URL.createObjectURL = createUrlMock
      URL.revokeObjectURL = revokeUrlMock
      const clickSpy = jest
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => {})

      try {
        let resolvePendingRender!: (value: any) => void
        mockRenderAdComposition.mockImplementationOnce(
          () =>
            new Promise(resolve => {
              resolvePendingRender = resolve
            })
        )

        const { result, unmount } = renderHook(() =>
          useAdStudio({
            currentStep: 4,
            config: {
              ...initialStudioConfig,
              productName: "Phase54 Reset Test",
              productDescription: "Studio reference monitor speaker."
            },
            generatedCopy: mockCopy,
            editableCopy: { ...mockCopy },
            generatedBackgrounds: [
              {
                id: "bg-reset",
                providerUsed: "cloudflare",
                modelUsed: "@cf/black-forest-labs/flux-2-klein-9b",
                promptUsed: mockCopy.backgroundPrompt,
                negativePromptUsed: "",
                formatUsed: "square",
                width: 1080,
                height: 1080,
                aspectRatio: "1:1",
                stabilityAspectRatio: "1:1",
                generatedAt: "2026-12-01T08:00:00.000Z",
                visual: {
                  base64: sampleDataUrl.split(",")[1],
                  format: "png",
                  dataUrl: sampleDataUrl,
                  aspectRatio: "1:1",
                  finishReason: "SUCCESS"
                }
              }
            ],
            selectedBackgroundId: "bg-reset"
          })
        )

        // Start export, then call reset() before renderAdComposition resolves
        let pendingExport!: Promise<boolean>
        act(() => {
          pendingExport = result.current.handleExportAd()
        })
        expect(result.current.isExporting).toBe(true)

        act(() => {
          result.current.reset()
        })
        expect(result.current.currentStep).toBe(1)
        expect(result.current.isExporting).toBe(false)

        await act(async () => {
          resolvePendingRender({
            blob: new Blob(["late-bytes"], { type: "image/png" }),
            dimensions: { width: 1080, height: 1080 },
            format: "square",
            mimeType: "image/png",
            renderedAt: "2026-12-01T08:05:00.000Z"
          })
          const ok = await pendingExport
          expect(ok).toBe(false)
        })

        // Stale render must not allocate object URLs, trigger download, or overwrite reset state
        expect(createUrlMock).not.toHaveBeenCalled()
        expect(clickSpy).not.toHaveBeenCalled()
        expect(result.current.lastExportResult).toBeNull()

        // Completed export schedules a 1000ms revoke timer; unmount revokes it cleanly without double-revoke
        mockRenderAdComposition.mockResolvedValueOnce({
          blob: new Blob(["fresh-bytes"], { type: "image/png" }),
          dimensions: { width: 1080, height: 1080 },
          format: "square",
          mimeType: "image/png",
          renderedAt: "2026-12-01T08:06:00.000Z"
        })

        const hook2 = renderHook(() =>
          useAdStudio({
            currentStep: 4,
            config: {
              ...initialStudioConfig,
              productName: "Phase54 Cleanup",
              productDescription: "Studio reference monitor speaker."
            },
            generatedCopy: mockCopy,
            editableCopy: { ...mockCopy },
            generatedBackgrounds: [
              {
                id: "bg-cleanup",
                providerUsed: "cloudflare",
                modelUsed: "@cf/black-forest-labs/flux-2-klein-9b",
                promptUsed: mockCopy.backgroundPrompt,
                negativePromptUsed: "",
                formatUsed: "square",
                width: 1080,
                height: 1080,
                aspectRatio: "1:1",
                stabilityAspectRatio: "1:1",
                generatedAt: "2026-12-01T08:00:00.000Z",
                visual: {
                  base64: sampleDataUrl.split(",")[1],
                  format: "png",
                  dataUrl: sampleDataUrl,
                  aspectRatio: "1:1",
                  finishReason: "SUCCESS"
                }
              }
            ],
            selectedBackgroundId: "bg-cleanup"
          })
        )

        await act(async () => {
          const ok = await hook2.result.current.handleExportAd()
          expect(ok).toBe(true)
        })
        expect(createUrlMock).toHaveBeenCalledTimes(1)
        expect(revokeUrlMock).not.toHaveBeenCalled()

        // Calling reset() before the 1000ms timer fires flushes & revokes immediately
        act(() => {
          hook2.result.current.reset()
        })
        expect(revokeUrlMock).toHaveBeenCalledTimes(1)
        expect(revokeUrlMock).toHaveBeenCalledWith(
          "blob:http://localhost/phase54-ad"
        )

        act(() => {
          jest.advanceTimersByTime(1500)
        })
        // Timer was cancelled cleanly, so revokeObjectURL is NOT called a second time
        expect(revokeUrlMock).toHaveBeenCalledTimes(1)

        // Verify unmount also flushes any un-revoked pending export URLs
        unmount()
        hook2.unmount()

        const hook3 = renderHook(() =>
          useAdStudio({
            currentStep: 4,
            config: {
              ...initialStudioConfig,
              productName: "Phase54 Unmount",
              productDescription: "Studio reference monitor speaker."
            },
            generatedCopy: mockCopy,
            editableCopy: { ...mockCopy },
            generatedBackgrounds: [
              {
                id: "bg-unmount",
                providerUsed: "cloudflare",
                modelUsed: "@cf/black-forest-labs/flux-2-klein-9b",
                promptUsed: mockCopy.backgroundPrompt,
                negativePromptUsed: "",
                formatUsed: "square",
                width: 1080,
                height: 1080,
                aspectRatio: "1:1",
                stabilityAspectRatio: "1:1",
                generatedAt: "2026-12-01T08:00:00.000Z",
                visual: {
                  base64: sampleDataUrl.split(",")[1],
                  format: "png",
                  dataUrl: sampleDataUrl,
                  aspectRatio: "1:1",
                  finishReason: "SUCCESS"
                }
              }
            ],
            selectedBackgroundId: "bg-unmount"
          })
        )
        mockRenderAdComposition.mockResolvedValueOnce({
          blob: new Blob(["unmount-bytes"], { type: "image/png" }),
          dimensions: { width: 1080, height: 1080 },
          format: "square",
          mimeType: "image/png",
          renderedAt: "2026-12-01T08:07:00.000Z"
        })
        await act(async () => {
          const ok = await hook3.result.current.handleExportAd()
          expect(ok).toBe(true)
        })
        expect(revokeUrlMock).toHaveBeenCalledTimes(1)
        hook3.unmount()
        expect(revokeUrlMock).toHaveBeenCalledTimes(2)
      } finally {
        clickSpy.mockRestore()
        URL.createObjectURL = originalCreateUrl
        URL.revokeObjectURL = originalRevokeUrl
        jest.useRealTimers()
      }
    })

    it("Phase 5.4 — disables Step 4 footer Export and Export All buttons during active copy generation or invalid variations", () => {
      const cfg = {
        ...initialStudioConfig,
        productName: "Lumina",
        price: "$199",
        offer: "20% OFF"
      }
      const bgItem = {
        id: "bg-footer",
        providerUsed: "cloudflare" as const,
        modelUsed: "@cf/black-forest-labs/flux-2-klein-9b" as const,
        promptUsed: mockCopy.backgroundPrompt,
        negativePromptUsed: "",
        formatUsed: "square" as const,
        width: 1080,
        height: 1080,
        aspectRatio: "1:1",
        stabilityAspectRatio: "1:1",
        generatedAt: "2026-12-01T08:00:00.000Z",
        visual: {
          base64: sampleDataUrl.split(",")[1],
          format: "png" as const,
          dataUrl: sampleDataUrl,
          aspectRatio: "1:1",
          finishReason: "SUCCESS"
        }
      }
      const built = buildAdCompositionInput({
        config: cfg,
        editableCopy: { ...mockCopy },
        badgeText: "$199 • 20% OFF",
        productImage: initialAsset,
        logoImage: initialAsset,
        selectedBackground: bgItem,
        styling: resolveInitialCompositionStyling(mockCopy)
      })

      const twoVariations = [
        {
          id: "var-1",
          name: "Var 1",
          preset: "minimal" as const,
          headline: mockCopy.headline,
          primaryText: mockCopy.primaryText,
          description: mockCopy.description,
          callToAction: mockCopy.callToAction,
          badgeText: "$199",
          badgeCustomized: false,
          backgroundId: "bg-footer",
          styling: resolveInitialCompositionStyling(mockCopy),
          initialSnapshot: {
            headline: mockCopy.headline,
            primaryText: mockCopy.primaryText,
            description: mockCopy.description,
            callToAction: mockCopy.callToAction,
            badgeText: "$199",
            badgeCustomized: false,
            backgroundId: "bg-footer",
            styling: resolveInitialCompositionStyling(mockCopy)
          },
          lastExportResult: null
        },
        {
          id: "var-2",
          name: "Var 2",
          preset: "bold" as const,
          headline: mockCopy.headline,
          primaryText: mockCopy.primaryText,
          description: mockCopy.description,
          callToAction: mockCopy.callToAction,
          badgeText: "$199",
          badgeCustomized: false,
          backgroundId: "bg-footer",
          styling: resolveInitialCompositionStyling(mockCopy),
          initialSnapshot: {
            headline: mockCopy.headline,
            primaryText: mockCopy.primaryText,
            description: mockCopy.description,
            callToAction: mockCopy.callToAction,
            badgeText: "$199",
            badgeCustomized: false,
            backgroundId: "bg-footer",
            styling: resolveInitialCompositionStyling(mockCopy)
          },
          lastExportResult: null
        }
      ]

      const { getAllByRole, getByRole, rerender } = render(
        React.createElement(AdStudioComposeStep, {
          config: cfg,
          generatedCopy: mockCopy,
          editableCopy: { ...mockCopy },
          editableBadgeText: "$199 • 20% OFF",
          productImage: initialAsset,
          logoImage: initialAsset,
          compositionStyling: resolveInitialCompositionStyling(mockCopy),
          compositionInput: built.input,
          compositionInputError: null,
          exportFormat: "png",
          exportQuality: 0.92,
          isExporting: false,
          isGeneratingCopy: true,
          exportError: null,
          lastExportResult: null,
          showInlinePreview: false,
          variations: twoVariations,
          activeVariationId: "var-1",
          generatedBackgrounds: [bgItem],
          selectedBackground: bgItem,
          onCopyFieldChange: jest.fn(),
          onEditableBadgeTextChange: jest.fn(),
          onStyleChange: jest.fn(),
          onStylePatch: jest.fn(),
          onRestoreCopyFromGenerated: jest.fn(),
          onResetCompositionStyling: jest.fn(),
          onExportFormatChange: jest.fn(),
          onExportQualityChange: jest.fn(),
          onExportAd: jest.fn(),
          onExportAllVariations: jest.fn(),
          onPrevStep: jest.fn()
        })
      )

      const exportAllButtons = getAllByRole("button", { name: /Export All/i }) as HTMLButtonElement[]
      expect(exportAllButtons.every(btn => btn.disabled)).toBe(true)
      const mainExportBtn = getByRole("button", {
        name: /Export & Download Advertisement/i
      }) as HTMLButtonElement
      expect(mainExportBtn.disabled).toBe(true)

      rerender(
        React.createElement(AdStudioComposeStep, {
          config: cfg,
          generatedCopy: mockCopy,
          editableCopy: { ...mockCopy, headline: "" },
          editableBadgeText: "$199 • 20% OFF",
          productImage: initialAsset,
          logoImage: initialAsset,
          compositionStyling: resolveInitialCompositionStyling(mockCopy),
          compositionInput: null,
          compositionInputError: "Headline is required.",
          exportFormat: "png",
          exportQuality: 0.92,
          isExporting: false,
          isGeneratingCopy: false,
          exportError: null,
          lastExportResult: null,
          showInlinePreview: false,
          variations: twoVariations.map(v => ({ ...v, headline: "" })),
          activeVariationId: "var-1",
          generatedBackgrounds: [bgItem],
          selectedBackground: bgItem,
          onCopyFieldChange: jest.fn(),
          onEditableBadgeTextChange: jest.fn(),
          onStyleChange: jest.fn(),
          onStylePatch: jest.fn(),
          onRestoreCopyFromGenerated: jest.fn(),
          onResetCompositionStyling: jest.fn(),
          onExportFormatChange: jest.fn(),
          onExportQualityChange: jest.fn(),
          onExportAd: jest.fn(),
          onExportAllVariations: jest.fn(),
          onPrevStep: jest.fn()
        })
      )

      expect(
        (
          getAllByRole("button", { name: /Export All/i }) as HTMLButtonElement[]
        ).every(btn => btn.disabled)
      ).toBe(true)
      expect(
        (
          getByRole("button", {
            name: /Export & Download Advertisement/i
          }) as HTMLButtonElement
        ).disabled
      ).toBe(true)
    })
  })
})
