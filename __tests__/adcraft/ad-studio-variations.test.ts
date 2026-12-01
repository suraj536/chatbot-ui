import { renderHook, act, render, fireEvent } from "@testing-library/react"
import React from "react"
import {
  useAdStudio,
  initialStudioConfig,
  initialAsset,
  AdStudioConfig,
  GeneratedBackgroundItem
} from "@/lib/adcraft/use-ad-studio"
import {
  buildAdExportFileName,
  buildFourPresetVariations,
  createAdVariation
} from "@/lib/adcraft/composition-helpers"
import { AdStudioComposeStep } from "@/components/adcraft/ad-studio-compose-step"
import { AdVariationManager } from "@/components/adcraft/ad-variation-manager"
import {
  GeneratedAdCopy,
  MAX_AD_VARIATIONS
} from "@/types/adcraft"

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

describe("Checkpoint 4.2 — Multiple Ad Variations (Hook, Presets, Canvas Comparison & Batch Export)", () => {
  const sampleDataUrl =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
  const secondBgDataUrl =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQzwAEjDAGACfMAgP8qLQvAAAAAElFTkSuQmCC"

  const mockCopy: GeneratedAdCopy = {
    headline: "Studio Sound Reinvented",
    primaryText:
      "Experience reference-grade acoustics built for daily studio focus.",
    description: "Free express shipping and two-year studio warranty.",
    callToAction: "Shop Now",
    visualDirection: "Matte headphones centered on minimalist slate pedestal.",
    backgroundPrompt:
      "Minimalist sunlit slate studio pedestal with clean open space, no text",
    suggestedLayout: {
      textPlacement: "bottom",
      productPlacement: "floating",
      colorPaletteSuggestion: ["#2563EB", "#0F172A"]
    },
    headlineAlternatives: [
      "Pure Acoustic Precision",
      "Claim Your Studio Edge",
      "Crafted For Quiet Genius"
    ],
    copyAlternatives: [
      "Turn any desk into an acoustic sanctuary with adaptive clarity.",
      "An editorial instrument engineered for uninterrupted creative flow."
    ]
  }

  let originalFetch: typeof global.fetch
  let originalCreateObjectUrl: typeof URL.createObjectURL | undefined
  let originalRevokeObjectUrl: typeof URL.revokeObjectURL | undefined
  let downloadedFilenames: string[]

  beforeEach(() => {
    jest.clearAllMocks()
    jest.useFakeTimers()
    downloadedFilenames = []
    originalFetch = global.fetch

    mockRenderAdCompositionToCanvas.mockImplementation(async (input: any) => ({
      layout: {
        dimensions: { width: 1080, height: 1080 },
        format: input?.format || "square"
      },
      mimeType: "image/png"
    }))

    mockRenderAdComposition.mockImplementation(async (input: any) => ({
      blob: new Blob(["mock-image-bytes"], {
        type:
          input?.outputFormat === "jpeg"
            ? "image/jpeg"
            : input?.outputFormat === "webp"
              ? "image/webp"
              : "image/png"
      }),
      mimeType:
        input?.outputFormat === "jpeg"
          ? "image/jpeg"
          : input?.outputFormat === "webp"
            ? "image/webp"
            : "image/png",
      dimensions: { width: 1080, height: 1080 },
      format: input?.format || "square",
      renderedAt: "2026-11-30T10:00:00.000Z"
    }))

    originalCreateObjectUrl = URL.createObjectURL
    originalRevokeObjectUrl = URL.revokeObjectURL
    URL.createObjectURL = jest.fn(() => "blob:mock-variation-url")
    URL.revokeObjectURL = jest.fn()

    const origCreateElement = document.createElement.bind(document)
    jest
      .spyOn(document, "createElement")
      .mockImplementation((tagName: string) => {
        const el = origCreateElement(tagName)
        if (tagName.toLowerCase() === "a") {
          const anchor = el as HTMLAnchorElement
          jest.spyOn(anchor, "click").mockImplementation(() => {
            downloadedFilenames.push(anchor.download)
          })
        }
        return el
      })
  })

  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
    global.fetch = originalFetch
    if (originalCreateObjectUrl) {
      URL.createObjectURL = originalCreateObjectUrl
    }
    if (originalRevokeObjectUrl) {
      URL.revokeObjectURL = originalRevokeObjectUrl
    }
  })

  async function setupStudioThroughStep4(multiBackground = false) {
    const fetchMock = jest.fn(async (url: RequestInfo | URL, _init?: RequestInit) => {
      const target = String(url)
      if (target.includes("/api/adcraft/generate-copy")) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => "req-copy-1" },
          json: async () => ({
            success: true,
            data: {
              copy: mockCopy,
              metadata: {
                provider: "cloudflare",
                model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
                source: "ai"
              }
            }
          })
        } as any
      }
      if (target.includes("/api/adcraft/generate-visual")) {
        const visCallCount = fetchMock.mock.calls.filter(c =>
          String(c[0]).includes("generate-visual")
        ).length
        const isSecond = visCallCount > 1
        const dataUrl = isSecond ? secondBgDataUrl : sampleDataUrl
        return {
          ok: true,
          status: 200,
          headers: { get: () => `req-vis-${visCallCount}` },
          json: async () => ({
            success: true,
            data: {
              image: {
                base64: dataUrl.split(",")[1],
                mimeType: "image/png",
                dataUrl,
                aspectRatio: "1:1"
              },
              format: {
                width: 1080,
                height: 1080,
                aspectRatio: "1:1",
                stabilityAspectRatio: "1:1"
              },
              metadata: {
                provider: "cloudflare",
                model: "@cf/black-forest-labs/flux-2-klein-9b",
                generatedAt: `2026-11-30T09:0${visCallCount}:00.000Z`
              }
            }
          })
        } as any
      }
      throw new Error(`Unexpected fetch URL in test: ${target}`)
    })
    global.fetch = fetchMock as any

    const hook = renderHook(() => useAdStudio())

    act(() => {
      hook.result.current.handleConfigChange("productName", "Aero Reference One")
      hook.result.current.handleConfigChange(
        "productDescription",
        "Closed-back wireless reference headphones for quiet creators."
      )
      hook.result.current.handleConfigChange("offer", "20% OFF")
    })

    await act(async () => {
      await hook.result.current.handleGenerateCopy()
    })

    act(() => {
      hook.result.current.handleNextStep()
    })

    await act(async () => {
      await hook.result.current.handleGenerateVisual()
      if (multiBackground) {
        await hook.result.current.handleGenerateVisual()
      }
    })

    act(() => {
      hook.result.current.handleNextStep()
    })

    return { hook, fetchMock }
  }

  it("1. Builds 4 distinct preset variations from existing copy alternatives & palette with zero extra AI calls", async () => {
    const { hook, fetchMock } = await setupStudioThroughStep4(true)
    const callsBeforePresets = fetchMock.mock.calls.length

    expect(hook.result.current.currentStep).toBe(4)
    expect(hook.result.current.variations).toHaveLength(1)

    act(() => {
      hook.result.current.handleGeneratePresetVariations()
    })

    // Zero new API calls
    expect(fetchMock.mock.calls.length).toBe(callsBeforePresets)

    const vars = hook.result.current.variations
    expect(vars).toHaveLength(4)
    expect(vars.map(v => v.preset)).toEqual([
      "minimal",
      "bold",
      "promotional",
      "editorial"
    ])

    // Distinct copy alternatives, placements, scales, and background assignments
    const [minimal, bold, promo, editorial] = vars
    expect(minimal.styling.textPlacement).toBe("center")
    expect(minimal.styling.showDescription).toBe(false)
    expect(minimal.styling.useSolidBackground).toBe(false)

    expect(bold.headline).toBe("Pure Acoustic Precision")
    expect(bold.styling.fontScale).toBeGreaterThan(minimal.styling.fontScale!)
    expect(bold.styling.textPlacement).toBe("top")
    expect(bold.styling.spacing).toBe("compact")

    expect(promo.headline).toBe("Claim Your Studio Edge")
    expect(promo.styling.showBadge).toBe(true)
    expect(promo.styling.accentColor).toBe("#DC2626")

    expect(editorial.styling.textPlacement).toBe("top")
    expect(editorial.styling.spacing).toBe("relaxed")
    expect(editorial.primaryText).toBe(mockCopy.copyAlternatives![1])

    // Step 3 generated 2 backgrounds — distributed across variations 1 & 2
    expect(minimal.backgroundId).toBe(hook.result.current.generatedBackgrounds[0].id)
    expect(bold.backgroundId).toBe(hook.result.current.generatedBackgrounds[1].id)
  })

  it("2. Helper buildFourPresetVariations constructs valid snapshots cleanly in pure unit context", () => {
    const list = buildFourPresetVariations({
      config: {
        ...initialStudioConfig,
        format: "portrait",
        price: "$249",
        offer: "Save $50",
        callToAction: "Buy Now"
      },
      generatedCopy: mockCopy,
      baseEditableCopy: {
        headline: mockCopy.headline,
        primaryText: mockCopy.primaryText,
        description: mockCopy.description,
        callToAction: mockCopy.callToAction
      },
      idPrefix: "unit"
    })

    expect(list).toHaveLength(4)
    expect(list.every(v => Boolean(v.initialSnapshot))).toBe(true)
    expect(new Set(list.map(v => v.id)).size).toBe(4)
    expect(list[2].badgeText).toBe("$249 • Save $50")
  })

  it("3. Edits active variation independently without mutating sibling variations", async () => {
    const { hook } = await setupStudioThroughStep4()

    act(() => {
      hook.result.current.handleGeneratePresetVariations()
    })

    const var1Id = hook.result.current.variations[0].id
    const var2Id = hook.result.current.variations[1].id

    // Edit Variation 1
    act(() => {
      hook.result.current.handleSelectVariation(var1Id)
      hook.result.current.handleCopyFieldChange("headline", "Custom V1 Headline")
      hook.result.current.handleEditableBadgeTextChange("LIMITED DROP")
      hook.result.current.handleCompositionStyleChange("accentColor", "#16A34A")
      hook.result.current.handleCompositionStyleChange("textPlacement", "top")
    })

    // Switch to Variation 2 and verify completely unaffected
    act(() => {
      hook.result.current.handleSelectVariation(var2Id)
    })

    expect(hook.result.current.editableCopy.headline).toBe("Pure Acoustic Precision")
    expect(hook.result.current.editableBadgeText).toBe("20% OFF")
    expect(hook.result.current.compositionStyling.accentColor).not.toBe("#16A34A")

    // Edit Variation 2 independently
    act(() => {
      hook.result.current.handleCopyFieldChange("callToAction", "Grab Bold Now")
    })

    // Switch back to Variation 1 and confirm its edits remained intact
    act(() => {
      hook.result.current.handleSelectVariation(var1Id)
    })

    expect(hook.result.current.editableCopy.headline).toBe("Custom V1 Headline")
    expect(hook.result.current.editableBadgeText).toBe("LIMITED DROP")
    expect(hook.result.current.compositionStyling.textPlacement).toBe("top")
    expect(hook.result.current.variations[1].callToAction).toBe("Grab Bold Now")
  })

  it("4. Supports adding/duplicating variations up to MAX_AD_VARIATIONS limit", async () => {
    const { hook } = await setupStudioThroughStep4()

    act(() => {
      hook.result.current.handleGeneratePresetVariations() // 4 variations
    })

    let addedId: string | null = null
    act(() => {
      addedId = hook.result.current.handleAddVariation("duplicate")
    })

    expect(addedId).toBeTruthy()
    expect(hook.result.current.variations).toHaveLength(5)
    expect(hook.result.current.activeVariationId).toBe(addedId)
    expect(hook.result.current.activeVariation.name).toContain("Copy")

    // Fill remaining up to MAX_AD_VARIATIONS (8)
    act(() => {
      hook.result.current.handleAddVariation("bold")
      hook.result.current.handleAddVariation("editorial")
      hook.result.current.handleAddVariation("custom")
    })

    expect(hook.result.current.variations).toHaveLength(MAX_AD_VARIATIONS)

    // Exceeding limit returns null cleanly
    let overflowId: string | null = "unexpected"
    act(() => {
      overflowId = hook.result.current.handleAddVariation("minimal")
    })

    expect(overflowId).toBeNull()
    expect(hook.result.current.variations).toHaveLength(MAX_AD_VARIATIONS)
  })

  it("5. Renames, restores individual initialSnapshot, and deletes variations while blocking deletion of last remaining variation", async () => {
    const { hook } = await setupStudioThroughStep4()

    act(() => {
      hook.result.current.handleGeneratePresetVariations()
    })

    const var1 = hook.result.current.variations[0]
    const var2 = hook.result.current.variations[1]

    // Rename validation
    let emptyRenameOk = true
    let validRenameOk = false
    act(() => {
      emptyRenameOk = hook.result.current.handleRenameVariation(var1.id, "   ")
      validRenameOk = hook.result.current.handleRenameVariation(
        var1.id,
        "VIP Minimal Launch"
      )
    })
    expect(emptyRenameOk).toBe(false)
    expect(validRenameOk).toBe(true)
    expect(hook.result.current.variations[0].name).toBe("VIP Minimal Launch")

    // Mutate both var1 & var2, then restore ONLY var1
    act(() => {
      hook.result.current.handleSelectVariation(var1.id)
      hook.result.current.handleCopyFieldChange("headline", "Modified V1")
      hook.result.current.handleSelectVariation(var2.id)
      hook.result.current.handleCopyFieldChange("headline", "Modified V2")
      hook.result.current.handleRestoreVariation(var1.id)
    })

    expect(hook.result.current.variations[0].headline).toBe(
      var1.initialSnapshot.headline
    )
    expect(hook.result.current.variations[1].headline).toBe("Modified V2")

    // Delete down to 1 variation
    const idsToDelete = hook.result.current.variations.slice(1).map(v => v.id)
    act(() => {
      idsToDelete.forEach(id => {
        expect(hook.result.current.handleDeleteVariation(id)).toBe(true)
      })
    })
    expect(hook.result.current.variations).toHaveLength(1)

    // Safeguard prevents deleting last remaining variation
    let deleteLastOk = true
    act(() => {
      deleteLastOk = hook.result.current.handleDeleteVariation(var1.id)
    })
    expect(deleteLastOk).toBe(false)
    expect(hook.result.current.variations).toHaveLength(1)
  })

  it("6. Preserves all variations, active selection, and per-variation edits when navigating across Steps 1 ↔ 2 ↔ 3 ↔ 4", async () => {
    const { hook } = await setupStudioThroughStep4(true)

    act(() => {
      hook.result.current.handleGeneratePresetVariations()
    })

    const boldId = hook.result.current.variations[1].id
    act(() => {
      hook.result.current.handleSelectVariation(boldId)
      hook.result.current.handleRenameVariation(boldId, "Hero Bold Nav Test")
      hook.result.current.handleCopyFieldChange(
        "headline",
        "Persisted Across Navigation"
      )
    })

    // Walk backward Step 4 -> 3 -> 2 -> 1 -> forward 2 -> 3 -> 4
    act(() => {
      hook.result.current.handlePrevStep()
    })
    expect(hook.result.current.currentStep).toBe(3)
    expect(hook.result.current.variations).toHaveLength(4)

    act(() => {
      hook.result.current.goToStep(1)
    })
    expect(hook.result.current.currentStep).toBe(1)

    act(() => {
      hook.result.current.handleNextStep() // -> 2
    })
    act(() => {
      hook.result.current.handleNextStep() // -> 3
    })
    act(() => {
      hook.result.current.handleNextStep() // -> 4
    })

    expect(hook.result.current.currentStep).toBe(4)
    expect(hook.result.current.variations).toHaveLength(4)
    expect(hook.result.current.activeVariation.name).toBe("Hero Bold Nav Test")
    expect(hook.result.current.editableCopy.headline).toBe(
      "Persisted Across Navigation"
    )
  })

  it("7. Preserves Checkpoint 4.1 single-ad filename without slug, and adds variation slugs for multi-variation single & batch exports", async () => {
    // Filename helper checks
    expect(
      buildAdExportFileName(
        "Aero Buds",
        "square",
        { width: 1080, height: 1080 },
        "png"
      )
    ).toBe("aero-buds-square-1080x1080.png")

    expect(
      buildAdExportFileName(
        "Aero Buds",
        "square",
        { width: 1080, height: 1080 },
        "webp",
        "Variation 2 — Bold"
      )
    ).toBe("aero-buds-variation-2-bold-square-1080x1080.webp")

    // Single-ad export via hook
    const { hook } = await setupStudioThroughStep4()
    await act(async () => {
      const ok = await hook.result.current.handleExportAd()
      expect(ok).toBe(true)
    })
    expect(downloadedFilenames[0]).toBe("aero-reference-one-square-1080x1080.png")

    // Generate 4 presets -> export active Variation 2 (testing SyntheticEvent safety + slug)
    act(() => {
      hook.result.current.handleGeneratePresetVariations()
    })
    act(() => {
      hook.result.current.handleSelectVariation(
        hook.result.current.variations[1].id
      )
      hook.result.current.handleExportFormatChange("jpeg")
    })

    // Simulate accidental SyntheticEvent passed as arg (like React onClick)
    await act(async () => {
      const ok = await hook.result.current.handleExportAd({
        type: "click"
      } as any)
      expect(ok).toBe(true)
    })
    expect(downloadedFilenames[1]).toBe(
      "aero-reference-one-variation-2-bold-square-1080x1080.jpg"
    )
    expect(hook.result.current.variations[1].lastExportResult?.fileName).toBe(
      "aero-reference-one-variation-2-bold-square-1080x1080.jpg"
    )

    // Batch export all 4 sequentially
    downloadedFilenames = []
    await act(async () => {
      const batchOk = await hook.result.current.handleExportAllVariations()
      expect(batchOk).toBe(true)
    })
    expect(downloadedFilenames).toHaveLength(4)
    expect(new Set(downloadedFilenames).size).toBe(4)
    expect(hook.result.current.lastBatchExportSummary?.exportedCount).toBe(4)
    expect(hook.result.current.lastBatchExportSummary?.failedCount).toBe(0)
  })

  it("8. Isolates partial export failures cleanly in handleExportAllVariations", async () => {
    const { hook } = await setupStudioThroughStep4()
    act(() => {
      hook.result.current.handleGeneratePresetVariations()
    })

    let renderCall = 0
    mockRenderAdComposition.mockImplementation(async (input: any) => {
      renderCall++
      if (renderCall === 2) {
        throw new Error("Simulated Canvas failure on Variation 2")
      }
      return {
        blob: new Blob(["ok"], { type: "image/png" }),
        mimeType: "image/png",
        dimensions: { width: 1080, height: 1080 },
        format: input.format,
        renderedAt: "2026-11-30T10:05:00.000Z"
      }
    })

    let ok = true
    await act(async () => {
      ok = await hook.result.current.handleExportAllVariations()
    })

    expect(ok).toBe(false)
    expect(hook.result.current.lastBatchExportSummary?.exportedCount).toBe(3)
    expect(hook.result.current.lastBatchExportSummary?.failedCount).toBe(1)
    expect(hook.result.current.lastBatchExportSummary?.results[1].success).toBe(
      false
    )
    expect(hook.result.current.exportError).toContain("Variation 2")
  })

  it("9. Supports explicit per-variation AI copy rewrite honoring active provider without silent failover", async () => {
    const { hook, fetchMock } = await setupStudioThroughStep4()
    act(() => {
      hook.result.current.handleGeneratePresetVariations()
    })
    act(() => {
      hook.result.current.handleSelectVariation(
        hook.result.current.variations[1].id
      )
      hook.result.current.handleCopyProviderChange("gemini")
    })

    const var0HeadlineBefore = hook.result.current.variations[0].headline

    fetchMock.mockImplementationOnce(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => "req-rewrite-gemini" },
      json: async () => ({
        success: true,
        data: {
          copy: {
            ...mockCopy,
            headline: "Gemini Rewritten Bold Headline",
            callToAction: "Explore Bold"
          },
          metadata: {
            provider: "gemini",
            model: "gemini-2.5-flash",
            source: "ai"
          }
        }
      })
    }))

    await act(async () => {
      const ok = await hook.result.current.handleRegenerateVariationCopyAI()
      expect(ok).toBe(true)
    })

    // Last call must send explicit provider "gemini" without silent switch
    const lastCall = fetchMock.mock.calls[fetchMock.mock.calls.length - 1]
    const lastFetchBody = JSON.parse(String(lastCall?.[1]?.body || "{}"))
    expect(lastFetchBody.provider).toBe("gemini")

    // Active variation updated; sibling variation untouched; Step 2 generatedCopy preserved
    expect(hook.result.current.editableCopy.headline).toBe(
      "Gemini Rewritten Bold Headline"
    )
    expect(hook.result.current.variations[0].headline).toBe(var0HeadlineBefore)
    expect(hook.result.current.generatedCopy?.headline).toBe(mockCopy.headline)
  })

  it("10. Renders AdVariationManager with real Canvas previews per card and avoids sibling redraws when editing active variation", async () => {
    const bgItem: GeneratedBackgroundItem = {
      id: "bg-1",
      providerUsed: "cloudflare",
      modelUsed: "@cf/black-forest-labs/flux-2-klein-9b",
      promptUsed: "studio backdrop",
      negativePromptUsed: "",
      formatUsed: "square",
      width: 1080,
      height: 1080,
      aspectRatio: "1:1",
      stabilityAspectRatio: "1:1",
      generatedAt: "2026-11-30T09:00:00.000Z",
      visual: {
        base64: sampleDataUrl.split(",")[1],
        format: "png",
        dataUrl: sampleDataUrl,
        aspectRatio: "1:1",
        finishReason: "SUCCESS"
      }
    }

    const aeroConfig: AdStudioConfig = {
      ...initialStudioConfig,
      productName: "Aero Studio",
      productDescription: "Wireless monitor headphones",
      format: "square"
    }

    const variations = buildFourPresetVariations({
      config: aeroConfig,
      generatedCopy: mockCopy,
      baseEditableCopy: mockCopy,
      generatedBackgrounds: [bgItem],
      selectedBackgroundId: "bg-1",
      idPrefix: "render"
    })

    const Wrapper: React.FC = () => {
      const [items, setItems] = React.useState(variations)
      const [activeId, setActiveId] = React.useState(variations[0].id)
      const active = items.find(v => v.id === activeId) || items[0]

      const wrapperConfig = React.useMemo(
        () => ({
          ...initialStudioConfig,
          productName: "Aero Studio",
          productDescription: "Wireless monitor headphones"
        }),
        []
      )
      const wrapperBackgrounds = React.useMemo(() => [bgItem], [])
      const handleCopyFieldChange = React.useCallback(
        (field: string, value: string) => {
          setItems(prev =>
            prev.map(v => (v.id === activeId ? { ...v, [field]: value } : v))
          )
        },
        [activeId]
      )
      const noop = React.useCallback(() => {}, [])
      const noopAsync = React.useCallback(async () => true, [])
      const noopAdd = React.useCallback(() => null, [])
      const handleRename = React.useCallback((id: string, name: string) => {
        setItems(prev => prev.map(v => (v.id === id ? { ...v, name } : v)))
        return true
      }, [])
      const handleDelete = React.useCallback((id: string) => {
        setItems(prev => (prev.length <= 1 ? prev : prev.filter(v => v.id !== id)))
        return true
      }, [])

      return React.createElement(AdStudioComposeStep, {
        config: wrapperConfig,
        generatedCopy: mockCopy,
        editableCopy: {
          headline: active.headline,
          primaryText: active.primaryText,
          description: active.description,
          callToAction: active.callToAction,
          backgroundPrompt: mockCopy.backgroundPrompt
        },
        editableBadgeText: active.badgeText,
        productImage: initialAsset,
        logoImage: initialAsset,
        compositionStyling: active.styling,
        compositionInput: null,
        compositionInputError: null,
        exportFormat: "png",
        exportQuality: 0.92,
        isExporting: false,
        exportError: null,
        lastExportResult: null,
        showInlinePreview: false,
        variations: items,
        activeVariationId: activeId,
        activeVariationName: active.name,
        generatedBackgrounds: wrapperBackgrounds,
        selectedBackground: bgItem,
        onCopyFieldChange: handleCopyFieldChange as any,
        onEditableBadgeTextChange: noop,
        onStyleChange: noop as any,
        onStylePatch: noop as any,
        onRestoreCopyFromGenerated: noop,
        onResetCompositionStyling: noop,
        onExportFormatChange: noop as any,
        onExportQualityChange: noop as any,
        onExportAd: noopAsync,
        onSelectVariation: setActiveId,
        onGeneratePresetVariations: noop,
        onAddVariation: noopAdd,
        onRenameVariation: handleRename,
        onDeleteVariation: handleDelete,
        onRestoreVariation: noop,
        onPrevStep: noop
      })
    }

    const {
      getAllByTestId,
      getByTestId,
      getByLabelText,
      getByText,
      getAllByText
    } = render(React.createElement(Wrapper))

    // 4 real Canvas elements inside comparison grid
    expect(getAllByTestId(/^ad-variation-canvas-preview-/)).toHaveLength(4)
    expect(getByTestId("active-variation-badge").textContent).toContain(
      "Variation 1 — Minimal"
    )

    await act(async () => {
      jest.advanceTimersByTime(100)
    })
    expect(mockRenderAdCompositionToCanvas).toHaveBeenCalledTimes(4)

    // Clear spy and edit ONLY active variation (Variation 1) headline
    mockRenderAdCompositionToCanvas.mockClear()

    fireEvent.change(getByLabelText(/Headline/i), {
      target: { value: "Memoized Canvas Update Only" }
    })

    await act(async () => {
      jest.advanceTimersByTime(100)
    })

    // Only Variation 1's Canvas preview should redraw — sibling Variations 2, 3, 4 skip redraw!
    expect(mockRenderAdCompositionToCanvas).toHaveBeenCalledTimes(1)
    expect(mockRenderAdCompositionToCanvas.mock.calls[0][0].headline).toBe(
      "Memoized Canvas Update Only"
    )

    // Switch active variation via comparison card button
    fireEvent.click(getByTestId(`select-variation-${variations[1].id}`))
    expect(getByTestId("active-variation-badge").textContent).toContain(
      "Variation 2 — Bold"
    )

    // Rename active variation inline
    fireEvent.click(getByLabelText("Rename Variation 2 — Bold"))
    const renameInput = getByLabelText("Rename Variation 2 — Bold")
    fireEvent.change(renameInput, { target: { value: "Midnight Bold Test" } })
    fireEvent.click(getByText("Save"))

    expect(getAllByText("Midnight Bold Test").length).toBeGreaterThanOrEqual(1)
    expect(getByTestId("active-variation-badge").textContent).toContain(
      "Midnight Bold Test"
    )
  })

  it("11. Disables Delete button when only 1 variation remains and disables AI rewrite under template provider", () => {
    const soloConfig: AdStudioConfig = {
      ...initialStudioConfig,
      productName: "Solo Product",
      productDescription: "Solo description"
    }

    const single = [
      createAdVariation({
        id: "only-1",
        name: "Solo Creative",
        preset: "minimal",
        config: soloConfig,
        generatedCopy: mockCopy,
        baseEditableCopy: mockCopy
      })
    ]

    const { getByLabelText, getByRole } = render(
      React.createElement(AdVariationManager, {
        variations: single,
        activeVariationId: "only-1",
        config: soloConfig,
        productImage: initialAsset,
        logoImage: initialAsset,
        generatedBackgrounds: [],
        selectedBackground: null,
        exportFormat: "png",
        exportQuality: 0.92,
        isExporting: false,
        copyProvider: "template",
        onSelectVariation: () => {},
        onGeneratePresetVariations: () => {},
        onAddVariation: () => null,
        onRenameVariation: () => true,
        onDeleteVariation: () => false,
        onRestoreVariation: () => {},
        onRegenerateVariationCopyAI: async () => true
      })
    )

    const deleteBtn = getByLabelText("Delete Solo Creative") as HTMLButtonElement
    expect(deleteBtn.disabled).toBe(true)

    const rewriteBtn = getByRole("button", {
      name: /AI Rewrite Active Copy/i
    }) as HTMLButtonElement
    expect(rewriteBtn.disabled).toBe(true)
  })

  it("12. Phase 5.4 — Deduplicates colliding, non-ASCII, and long-prefix variation export filenames cleanly across batch and single exports", async () => {
    const { hook } = await setupStudioThroughStep4()

    act(() => {
      hook.result.current.handleGeneratePresetVariations()
    })

    const v1 = hook.result.current.variations[0].id
    const v2 = hook.result.current.variations[1].id
    const v3 = hook.result.current.variations[2].id
    const v4 = hook.result.current.variations[3].id

    act(() => {
      hook.result.current.handleRenameVariation(v1, "Hero Launch")
      hook.result.current.handleRenameVariation(v2, "Hero Launch")
      hook.result.current.handleRenameVariation(v3, "✨")
      hook.result.current.handleRenameVariation(v4, "🔥")
    })

    // Single export on colliding second sibling gets deterministic -2 suffix
    await act(async () => {
      const ok = await hook.result.current.handleExportAd(v2)
      expect(ok).toBe(true)
    })
    expect(downloadedFilenames[0]).toBe(
      "aero-reference-one-hero-launch-square-1080x1080-2.png"
    )

    // Batch export produces 4 distinct filenames even with duplicate & emoji names
    downloadedFilenames = []
    await act(async () => {
      const batchOk = await hook.result.current.handleExportAllVariations()
      expect(batchOk).toBe(true)
    })

    expect(downloadedFilenames).toHaveLength(4)
    expect(new Set(downloadedFilenames).size).toBe(4)
    expect(downloadedFilenames[0]).toBe(
      "aero-reference-one-hero-launch-square-1080x1080.png"
    )
    expect(downloadedFilenames[1]).toBe(
      "aero-reference-one-hero-launch-square-1080x1080-2.png"
    )
    expect(downloadedFilenames[2]).toContain(`-${v3}-square-1080x1080.png`)
    expect(downloadedFilenames[3]).toContain(`-${v4}-square-1080x1080.png`)
  })

  it("13. Phase 5.4 — Rejects empty rendered blobs and blocks exports while AI generation is active", async () => {
    const { hook, fetchMock } = await setupStudioThroughStep4()

    // Empty 0-byte blob fails cleanly and releases exporting flag
    mockRenderAdComposition.mockResolvedValueOnce({
      blob: new Blob([], { type: "image/png" }),
      mimeType: "image/png",
      dimensions: { width: 1080, height: 1080 },
      format: "square",
      renderedAt: new Date().toISOString()
    })

    await act(async () => {
      const ok = await hook.result.current.handleExportAd()
      expect(ok).toBe(false)
    })
    expect(hook.result.current.isExporting).toBe(false)
    expect(hook.result.current.exportError).toMatch(/empty file/i)

    // Block exports while copy rewrite is actively pending
    let resolveCopy!: (value: any) => void
    fetchMock.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveCopy = resolve
        })
    )

    let rewritePromise!: Promise<boolean>
    act(() => {
      rewritePromise = hook.result.current.handleRegenerateVariationCopyAI()
    })
    expect(hook.result.current.isGeneratingCopy).toBe(true)

    await act(async () => {
      const blocked = await hook.result.current.handleExportAd()
      expect(blocked).toBe(false)
    })
    expect(hook.result.current.exportError).toMatch(/active AI generation/i)

    await act(async () => {
      resolveCopy({
        ok: true,
        status: 200,
        headers: { get: () => "req-resolve" },
        json: async () => ({
          success: true,
          data: {
            copy: mockCopy,
            metadata: {
              provider: "cloudflare",
              model: "@cf/meta/llama-3.1-8b-instruct",
              source: "ai"
            }
          }
        })
      })
      await rewritePromise
    })
  })

  it("14. Phase 5.4 — Disables card Export & Export All in AdVariationManager when generating copy or when no variation is valid", () => {
    const soloConfig: AdStudioConfig = {
      ...initialStudioConfig,
      productName: "Guard Product",
      productDescription: "Guard description"
    }

    const bgItem: GeneratedBackgroundItem = {
      id: "bg-guard",
      providerUsed: "cloudflare",
      modelUsed: "@cf/black-forest-labs/flux-2-klein-9b",
      promptUsed: "studio backdrop",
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

    const validPair = buildFourPresetVariations({
      config: soloConfig,
      generatedCopy: mockCopy,
      baseEditableCopy: mockCopy,
      generatedBackgrounds: [bgItem],
      selectedBackgroundId: "bg-guard",
      idPrefix: "guard"
    }).slice(0, 2)

    const { getByRole, getByLabelText, rerender } = render(
      React.createElement(AdVariationManager, {
        variations: validPair,
        activeVariationId: validPair[0].id,
        config: soloConfig,
        productImage: initialAsset,
        logoImage: initialAsset,
        generatedBackgrounds: [bgItem],
        selectedBackground: bgItem,
        exportFormat: "png",
        exportQuality: 0.92,
        isExporting: false,
        isGeneratingCopy: true,
        copyProvider: "cloudflare",
        onSelectVariation: () => {},
        onGeneratePresetVariations: () => {},
        onAddVariation: () => null,
        onRenameVariation: () => true,
        onDeleteVariation: () => true,
        onRestoreVariation: () => {},
        onExportVariation: async () => true,
        onExportAllVariations: async () => true
      })
    )

    expect(
      (
        getByRole("button", {
          name: /Export All/i
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    expect(
      (getByLabelText(`Export ${validPair[0].name}`) as HTMLButtonElement)
        .disabled
    ).toBe(true)

    const invalidPair = validPair.map(v => ({
      ...v,
      headline: ""
    }))

    rerender(
      React.createElement(AdVariationManager, {
        variations: invalidPair,
        activeVariationId: invalidPair[0].id,
        config: soloConfig,
        productImage: initialAsset,
        logoImage: initialAsset,
        generatedBackgrounds: [bgItem],
        selectedBackground: bgItem,
        exportFormat: "png",
        exportQuality: 0.92,
        isExporting: false,
        isGeneratingCopy: false,
        copyProvider: "cloudflare",
        onSelectVariation: () => {},
        onGeneratePresetVariations: () => {},
        onAddVariation: () => null,
        onRenameVariation: () => true,
        onDeleteVariation: () => true,
        onRestoreVariation: () => {},
        onExportVariation: async () => true,
        onExportAllVariations: async () => true
      })
    )

    expect(
      (
        getByRole("button", {
          name: /Export All/i
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
  })
})
