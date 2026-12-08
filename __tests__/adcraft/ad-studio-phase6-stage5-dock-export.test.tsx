import React from "react"
import { act, fireEvent, render, within } from "@testing-library/react"
import { AdStudio } from "@/components/adcraft/ad-studio"
import { AdVariationManager } from "@/components/adcraft/ad-variation-manager"
import { AdStudioComposeStep } from "@/components/adcraft/ad-studio-compose-step"
import {
  buildFourPresetVariations,
  resolveInitialCompositionStyling
} from "@/lib/adcraft/composition-helpers"
import {
  AdStudioConfig,
  EditableAdCopy,
  GeneratedBackgroundItem,
  initialAsset,
  initialStudioConfig
} from "@/lib/adcraft/use-ad-studio"
import {
  AD_FORMATS,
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
    push: jest.fn(),
    replace: jest.fn()
  })
}))

const sampleDataUrl =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

const baseConfig: AdStudioConfig = {
  ...initialStudioConfig,
  productName: "Solstice Desk Lamp",
  productDescription: "Machined aluminum daylight studio luminaire.",
  callToAction: "Shop Now"
}

const sampleCopy: GeneratedAdCopy = {
  headline: "Stage 5 Balanced Light",
  primaryText: "Uniform architectural illumination built for creative studios.",
  description: "Stepless dimming with crisp daylight fidelity.",
  callToAction: "Shop Now",
  visualDirection: "Minimal travertine pedestal.",
  backgroundPrompt: "Warm travertine architectural pedestal in soft daylight",
  suggestedLayout: {
    textPlacement: "bottom",
    productPlacement: "center"
  }
}

const sampleEditableCopy: EditableAdCopy = {
  headline: sampleCopy.headline,
  primaryText: sampleCopy.primaryText,
  description: sampleCopy.description,
  callToAction: sampleCopy.callToAction,
  backgroundPrompt: sampleCopy.backgroundPrompt
}

const sampleBackground: GeneratedBackgroundItem = {
  id: "bg-stage5-1",
  providerUsed: "stability",
  modelUsed: "stability-image-ultra",
  promptUsed: sampleCopy.backgroundPrompt,
  negativePromptUsed: "",
  formatUsed: "square",
  width: 1080,
  height: 1080,
  aspectRatio: "1:1",
  stabilityAspectRatio: "1:1",
  generatedAt: "2026-12-08T08:00:00Z",
  visual: {
    base64: sampleDataUrl.split(",")[1],
    format: "png",
    dataUrl: sampleDataUrl,
    aspectRatio: "1:1",
    finishReason: "SUCCESS",
    width: 1080,
    height: 1080
  }
}

function assertLightModeTokens(container: HTMLElement) {
  const nodes = [
    container,
    ...Array.from(container.querySelectorAll<HTMLElement>("*"))
  ]
  for (const node of nodes) {
    const cls =
      typeof node.className === "string"
        ? node.className
        : node.getAttribute("class") || ""
    expect(cls).not.toMatch(/\bdark:/)
    expect(cls).not.toMatch(/\bshadow-2xs\b/)
    expect(cls).not.toMatch(/\bshadow-xs\b/)
  }
}

async function advanceStudioToStep4(studio: ReturnType<typeof render>) {
  fireEvent.change(studio.getByLabelText(/Product Name/i), {
    target: { value: "Solstice Desk Lamp" }
  })
  fireEvent.change(studio.getByLabelText(/Product Description/i), {
    target: { value: "Machined aluminum daylight studio luminaire." }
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
}

describe("Phase 6 Stage 5 — Bottom Variation Dock & Export Integration Polish", () => {
  const originalFetch = global.fetch
  const originalCreateObjectURL = URL.createObjectURL
  const originalRevokeObjectURL = URL.revokeObjectURL
  const originalAnchorClick = HTMLAnchorElement.prototype.click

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
    mockRenderAdComposition.mockResolvedValue({
      blob: new Blob(["png-bytes"], { type: "image/png" }),
      dimensions: { width: 1080, height: 1080 },
      format: "square",
      mimeType: "image/png",
      renderedAt: "2026-12-08T08:05:00Z"
    })
    URL.createObjectURL = jest.fn(() => "blob:adcraft-stage5-export")
    URL.revokeObjectURL = jest.fn()
    HTMLAnchorElement.prototype.click = jest.fn()

    global.fetch = jest.fn().mockImplementation(async (input: any) => {
      const url = typeof input === "string" ? input : input?.url || ""
      if (url.includes("/api/adcraft/generate-copy")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              copy: sampleCopy,
              metadata: {
                provider: "cloudflare",
                model: "@cf/meta/llama-3.1-8b-instruct-fp8",
                generatedAt: "2026-12-08T08:00:00Z"
              }
            }
          })
        } as Response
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
              generatedAt: "2026-12-08T08:00:00Z",
              promptLength: 40
            }
          }
        })
      } as Response
    })
  })

  afterEach(() => {
    jest.useRealTimers()
    global.fetch = originalFetch
    URL.createObjectURL = originalCreateObjectURL
    URL.revokeObjectURL = originalRevokeObjectURL
    HTMLAnchorElement.prototype.click = originalAnchorClick
  })

  it("synchronizes variation creation, selection, renaming, deletion, and export state across Dock, Left Rail, Canvas, and Properties", async () => {
    const studio = render(<AdStudio workspaceId="ws-stage5" />)
    await advanceStudioToStep4(studio)

    const leftRail = studio.getByTestId("ad-studio-left-rail")
    const canvasMain = studio.getByRole("main", {
      name: "Creative artboard preview"
    })
    const propertiesPanel = studio.getByTestId("ad-studio-properties-panel")
    const dock = studio.getByTestId("ad-studio-variation-dock")

    expect(
      within(dock).getByTestId("variation-dock-export-target").textContent
    ).toContain("PNG · Lossless · 1080×1080")

    // Generate 4 preset variations via Bottom Dock
    fireEvent.click(
      within(dock).getByRole("button", { name: /Generate 4 Preset Variations/i })
    )
    expect(
      within(leftRail).getByText(new RegExp(`4 \\/ ${MAX_AD_VARIATIONS}`))
    ).toBeTruthy()
    expect(within(canvasMain).getByText("Variations (4)")).toBeTruthy()
    expect(within(dock).getAllByRole("article")).toHaveLength(4)

    // Select variation 2 via Bottom Dock and verify 4-region sync
    const secondCardSelect = within(dock).getAllByRole("button", {
      name: /Select variation 2 of 4/i
    })[0]
    fireEvent.click(secondCardSelect)
    expect(
      within(propertiesPanel).getByTestId("active-variation-badge").textContent
    ).toContain("Variation 2 — Bold")
    expect(
      within(dock).getByTestId("variation-manager-active-badge").textContent
    ).toContain("Variation 2 — Bold")
    expect(
      within(leftRail)
        .getByRole("button", { name: /2\. Variation 2 — Bold/i })
        .getAttribute("aria-current")
    ).toBe("true")

    // Rename variation 2 and verify live propagation
    fireEvent.click(
      within(dock).getByRole("button", { name: "Rename Variation 2 — Bold" })
    )
    const renameInput = within(dock).getByLabelText("Rename Variation 2 — Bold")
    fireEvent.change(renameInput, { target: { value: "Spotlight Edition" } })
    fireEvent.click(within(dock).getByRole("button", { name: "Save" }))

    expect(
      within(propertiesPanel).getByTestId("active-variation-badge").textContent
    ).toContain("Spotlight Edition")
    expect(within(canvasMain).getAllByText("Spotlight Edition")).toHaveLength(2)
    expect(
      within(leftRail).getByRole("button", { name: /2\. Spotlight Edition/i })
    ).toBeTruthy()

    // Trigger real single export from Properties Panel and verify Blob + cleanup + dock badge
    jest.useFakeTimers()
    await act(async () => {
      fireEvent.click(
        within(propertiesPanel).getByRole("button", {
          name: /Export & Download Advertisement/i
        })
      )
    })
    expect(mockRenderAdComposition).toHaveBeenCalled()
    expect(URL.createObjectURL).toHaveBeenCalled()
    await act(async () => {
      jest.advanceTimersByTime(1000)
    })
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(
      "blob:adcraft-stage5-export"
    )
    jest.useRealTimers()
    expect(within(propertiesPanel).getByRole("status").textContent).toContain(
      "Downloaded"
    )
    expect(within(dock).getByText("Exported PNG")).toBeTruthy()

    // Trigger real batch Export All from Dock and verify status banner
    await act(async () => {
      fireEvent.click(
        within(dock).getByRole("button", { name: /Export All \(4\)/i })
      )
    })
    expect(
      within(dock).getByTestId("variation-batch-export-status").textContent
    ).toContain("Batch Export: exported 4 of 4 variations.")

    // Delete variation 2 -> count drops to 3 across Dock & Left Rail, focus recovers
    fireEvent.click(
      within(dock).getByRole("button", { name: "Delete Spotlight Edition" })
    )
    expect(within(dock).getAllByRole("article")).toHaveLength(3)
    expect(
      within(leftRail).getByText(new RegExp(`3 \\/ ${MAX_AD_VARIATIONS}`))
    ).toBeTruthy()

    assertLightModeTokens(dock)
  })

  it("surfaces partial batch export errors cleanly, honors MAX_AD_VARIATIONS limit, and preserves grid responsive classes", () => {
    const variations = buildFourPresetVariations({
      config: baseConfig,
      generatedCopy: sampleCopy,
      baseEditableCopy: sampleEditableCopy,
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    })
    const maxedList = Array.from({ length: MAX_AD_VARIATIONS }, (_, idx) => ({
      ...variations[idx % variations.length],
      id: `stage5-v-${idx + 1}`,
      name: `Variant ${idx + 1}`
    }))

    const view = render(
      <AdVariationManager
        variations={maxedList}
        activeVariationId="stage5-v-1"
        config={baseConfig}
        productImage={initialAsset}
        logoImage={initialAsset}
        generatedBackgrounds={[sampleBackground]}
        selectedBackground={sampleBackground}
        exportFormat="webp"
        exportQuality={0.86}
        isExporting={false}
        lastBatchExportSummary={{
          exportedCount: 7,
          failedCount: 1,
          exportedAt: "2026-12-08T08:15:00Z",
          results: [
            {
              variationId: "stage5-v-2",
              variationName: "Variant 2",
              fileName: "variant-2.webp",
              success: false,
              error: "Canvas security taint prevented WebP encoding."
            }
          ]
        }}
        onSelectVariation={jest.fn()}
        onGeneratePresetVariations={jest.fn()}
        onAddVariation={jest.fn().mockReturnValue(null)}
        onRenameVariation={jest.fn().mockReturnValue(true)}
        onDeleteVariation={jest.fn().mockReturnValue(true)}
        onRestoreVariation={jest.fn()}
        onExportVariation={jest.fn().mockResolvedValue(true)}
        onExportAllVariations={jest.fn().mockResolvedValue(true)}
      />
    )

    assertLightModeTokens(view.container)

    const grid = view.getByTestId("variation-comparison-grid")
    expect(grid.className).toContain("ad-dock-grid")

    expect(
      view.getByTestId("variation-dock-export-target").textContent
    ).toContain("WEBP · 86% · 1080×1080")

    const batchStatus = view.getByTestId("variation-batch-export-status")
    expect(batchStatus.textContent).toContain("1 failed")
    expect(batchStatus.textContent).toContain(
      "Variant 2: Canvas security taint prevented WebP encoding."
    )

    const limitBtn = view.getByRole("button", {
      name: new RegExp(`Limit Reached \\(${MAX_AD_VARIATIONS}\\)`)
    }) as HTMLButtonElement
    expect(limitBtn.disabled).toBe(true)
  })

  it("distinguishes primary individual export from secondary batch export and keeps loading/error accessibility in AdStudioComposeStep", () => {
    const variations = buildFourPresetVariations({
      config: baseConfig,
      generatedCopy: sampleCopy,
      baseEditableCopy: sampleEditableCopy,
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    })

    const compose = render(
      <AdStudioComposeStep
        config={baseConfig}
        generatedCopy={sampleCopy}
        editableCopy={sampleEditableCopy}
        editableBadgeText="20% OFF"
        productImage={initialAsset}
        logoImage={initialAsset}
        compositionStyling={resolveInitialCompositionStyling(sampleCopy)}
        compositionInput={null}
        compositionInputError={null}
        exportFormat="png"
        exportQuality={0.92}
        isExporting={true}
        exportError="Export aborted during test simulation."
        lastExportResult={null}
        showInlinePreview={false}
        showInlineVariations={false}
        variations={variations}
        activeVariationId={variations[0].id}
        activeVariationName={variations[0].name}
        generatedBackgrounds={[sampleBackground]}
        selectedBackground={sampleBackground}
        onCopyFieldChange={jest.fn()}
        onEditableBadgeTextChange={jest.fn()}
        onStyleChange={jest.fn()}
        onStylePatch={jest.fn()}
        onRestoreCopyFromGenerated={jest.fn()}
        onResetCompositionStyling={jest.fn()}
        onExportFormatChange={jest.fn()}
        onExportQualityChange={jest.fn()}
        onExportAd={jest.fn().mockResolvedValue(true)}
        onSelectVariation={jest.fn()}
        onGeneratePresetVariations={jest.fn()}
        onAddVariation={jest.fn().mockReturnValue(null)}
        onRenameVariation={jest.fn().mockReturnValue(true)}
        onDeleteVariation={jest.fn().mockReturnValue(true)}
        onRestoreVariation={jest.fn()}
        onExportAllVariations={jest.fn().mockResolvedValue(true)}
        onPrevStep={jest.fn()}
      />
    )

    assertLightModeTokens(compose.container)

    const primaryExportBtn = compose.getByRole("button", {
      name: /Rendering & Exporting.../i
    }) as HTMLButtonElement
    const batchExportBtn = compose.getByRole("button", {
      name: /Export All \(4\)/i
    }) as HTMLButtonElement
    expect(primaryExportBtn.disabled).toBe(true)
    expect(batchExportBtn.disabled).toBe(true)
    expect(primaryExportBtn.className).toContain("font-semibold")
    expect(compose.getByRole("alert").textContent).toContain(
      "Export aborted during test simulation."
    )
  })
})
