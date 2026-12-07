import React from "react"
import { fireEvent, render, within } from "@testing-library/react"
import { AdStudioConfigStep } from "@/components/adcraft/ad-studio-config-step"
import { AdStudioCopyStep } from "@/components/adcraft/ad-studio-copy-step"
import { AdStudioVisualStep } from "@/components/adcraft/ad-studio-visual-step"
import { AdStudioComposeStep } from "@/components/adcraft/ad-studio-compose-step"
import { AdVariationManager } from "@/components/adcraft/ad-variation-manager"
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
import { GeneratedAdCopy, MAX_AD_VARIATIONS } from "@/types/adcraft"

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

const baseConfig: AdStudioConfig = {
  ...initialStudioConfig,
  productName: "Aero Studio Lamp",
  productDescription: "Minimalist architectural aluminum desk luminaire.",
  brandName: "Lumina",
  callToAction: "Shop Now"
}

const sampleCopy: GeneratedAdCopy = {
  headline: "Architectural Daylight Clarity",
  primaryText:
    "Precision aluminum desk luminaire engineered for calm focus.",
  description: "Stepless dimming with warm daylight reproduction.",
  callToAction: "Shop Now",
  visualDirection: "Minimalist anodized lamp on pale stone desk.",
  backgroundPrompt:
    "Minimalist pale travertine desk bathed in soft morning studio light",
  suggestedLayout: {
    textPlacement: "bottom",
    productPlacement: "center",
    colorPaletteSuggestion: ["#C49A52", "#4779B8"]
  },
  headlineAlternatives: [
    "Architectural Daylight Clarity",
    "Focus Lit Cleanly"
  ],
  copyAlternatives: [
    "Precision aluminum desk luminaire engineered for calm focus.",
    "Daylight clarity designed for distraction-free workspaces."
  ]
}

const sampleEditableCopy: EditableAdCopy = {
  headline: sampleCopy.headline,
  primaryText: sampleCopy.primaryText,
  description: sampleCopy.description,
  callToAction: sampleCopy.callToAction,
  backgroundPrompt: sampleCopy.backgroundPrompt
}

const bgOne: GeneratedBackgroundItem = {
  id: "bg-stage3-1",
  providerUsed: "stability",
  modelUsed: "stability-image-ultra",
  promptUsed: sampleCopy.backgroundPrompt,
  negativePromptUsed: "",
  formatUsed: "square",
  width: 1080,
  height: 1080,
  aspectRatio: "1:1",
  stabilityAspectRatio: "1:1",
  generatedAt: "2026-12-04T10:00:00.000Z",
  visual: {
    base64: sampleDataUrl.split(",")[1],
    format: "png",
    dataUrl: sampleDataUrl,
    aspectRatio: "1:1",
    finishReason: "SUCCESS",
    seed: 123456
  }
}

const bgTwo: GeneratedBackgroundItem = {
  ...bgOne,
  id: "bg-stage3-2",
  providerUsed: "cloudflare",
  modelUsed: "@cf/black-forest-labs/flux-2-klein-9b"
}

function assertNoDarkOrLegacyClasses(container: HTMLElement) {
  const nodes = container.querySelectorAll("[class]")
  nodes.forEach(node => {
    const cls = node.getAttribute("class") || ""
    expect(cls).not.toMatch(/(?:^|\s)dark:/)
    expect(cls).not.toMatch(/(?:^|\s)shadow-xs(?:\s|$)/)
    expect(cls).not.toMatch(/(?:^|\s)shadow-2xs(?:\s|$)/)
  })
}

describe("Phase 5.6 Stage 3 — Internal Editor Cards, Composition Controls & Variation Workspace", () => {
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
  })

  it("renders Step 1 configuration, format selection states, upload controls, and commercial counter badge in light-mode tokens", () => {
    const onConfigChange = jest.fn()
    const step1 = render(
      <AdStudioConfigStep
        config={baseConfig}
        productImage={{
          ...initialAsset,
          dataUrl: sampleDataUrl,
          name: "lamp-cutout.png",
          size: 24576,
          width: 600,
          height: 600,
          hasAlpha: true
        }}
        logoImage={{
          ...initialAsset,
          dataUrl: sampleDataUrl,
          name: "lumina-mark.png",
          size: 8192
        }}
        validationErrors={{}}
        onConfigChange={onConfigChange}
        onProductImageSelect={jest.fn().mockResolvedValue(true)}
        onProductImageRemove={jest.fn()}
        onLogoImageSelect={jest.fn().mockResolvedValue(true)}
        onLogoImageRemove={jest.fn()}
        onContinue={jest.fn()}
      />
    )

    assertNoDarkOrLegacyClasses(step1.container)

    const squareBtn = step1.getByRole("button", { name: /1080×1080/i })
    expect(squareBtn.getAttribute("aria-pressed")).toBe("true")
    expect(squareBtn.className).toContain("border-brand-gold")

    const storyBtn = step1.getByRole("button", { name: /1080×1920/i })
    expect(storyBtn.getAttribute("aria-pressed")).toBe("false")

    expect(step1.getAllByRole("button", { name: "Replace" })).toHaveLength(2)
    expect(step1.getByText("Transparent Cutout")).toBeTruthy()
    expect(step1.getByText("2 filled")).toBeTruthy()
  })

  it("renders Step 2 loading, ready, and editable copy hierarchy with read-only guidance distinction", () => {
    const loadingStep2 = render(
      <AdStudioCopyStep
        workspaceId="ws-stage3"
        config={baseConfig}
        generatedCopy={null}
        editableCopy={sampleEditableCopy}
        isGeneratingCopy={true}
        copyGenerationError={null}
        isCopyStale={false}
        onCopyFieldChange={jest.fn()}
        onSelectHeadlineAlternative={jest.fn()}
        onSelectCopyAlternative={jest.fn()}
        onGenerateCopy={jest.fn().mockResolvedValue(true)}
        onPrevStep={jest.fn()}
        onNextStep={jest.fn()}
      />
    )
    assertNoDarkOrLegacyClasses(loadingStep2.container)
    expect(loadingStep2.getByTestId("copy-generation-loading-status")).toBeTruthy()

    const editingStep2 = render(
      <AdStudioCopyStep
        workspaceId="ws-stage3"
        config={baseConfig}
        generatedCopy={sampleCopy}
        generatedCopyMeta={{
          provider: "cloudflare",
          model: "@cf/meta/llama-3.1-8b-instruct-fp8",
          source: "ai"
        }}
        editableCopy={sampleEditableCopy}
        isGeneratingCopy={false}
        copyGenerationError={null}
        isCopyStale={true}
        onCopyFieldChange={jest.fn()}
        onSelectHeadlineAlternative={jest.fn()}
        onSelectCopyAlternative={jest.fn()}
        onGenerateCopy={jest.fn().mockResolvedValue(true)}
        onPrevStep={jest.fn()}
        onNextStep={jest.fn()}
      />
    )

    assertNoDarkOrLegacyClasses(editingStep2.container)
    expect(editingStep2.getByText("Editable Ad Copy Fields")).toBeTruthy()
    expect(editingStep2.getByText("Read-only reference")).toBeTruthy()
    expect(editingStep2.getByText("Live Blueprint Synced")).toBeTruthy()

    const selectedAlt = editingStep2.getByRole("button", {
      name: "Architectural Daylight Clarity"
    })
    expect(selectedAlt.getAttribute("aria-pressed")).toBe("true")
    expect(selectedAlt.className).toContain("border-brand-gold")
  })

  it("renders Step 3 selected background thumbnails, index badges, and light-mode stale notice", () => {
    const onSelectBackground = jest.fn()
    const step3 = render(
      <AdStudioVisualStep
        workspaceId="ws-stage3"
        config={baseConfig}
        backgroundPrompt={sampleCopy.backgroundPrompt}
        visualProvider="stability"
        visualModel="stability-image-ultra"
        negativePrompt=""
        visualSeed=""
        generatedBackgrounds={[bgOne, bgTwo]}
        selectedBackground={bgOne}
        isGeneratingVisual={false}
        visualGenerationError={null}
        visualFieldErrors={{}}
        isVisualPromptStale={true}
        isVisualFormatStale={false}
        isVisualStale={true}
        staleVisualAcknowledged={false}
        onBackgroundPromptChange={jest.fn()}
        onVisualModelChange={jest.fn()}
        onNegativePromptChange={jest.fn()}
        onVisualSeedChange={jest.fn()}
        onGenerateVisual={jest.fn().mockResolvedValue(true)}
        onSelectBackground={onSelectBackground}
        onRevertPromptToSelected={jest.fn()}
        onAcknowledgeStaleVisual={jest.fn()}
        onPrevStep={jest.fn()}
        onNextStep={jest.fn()}
      />
    )

    assertNoDarkOrLegacyClasses(step3.container)
    expect(step3.getByText("Selected Background Out of Sync")).toBeTruthy()
    expect(step3.getByText("#1")).toBeTruthy()
    expect(step3.getByText("#2")).toBeTruthy()

    const thumbOne = step3.getByRole("button", {
      name: "Select generated background variation 1"
    })
    const thumbTwo = step3.getByRole("button", {
      name: "Select generated background variation 2"
    })
    expect(thumbOne.getAttribute("aria-pressed")).toBe("true")
    expect(thumbOne.className).toContain("border-brand-gold")
    expect(thumbTwo.getAttribute("aria-pressed")).toBe("false")

    fireEvent.click(thumbTwo)
    expect(onSelectBackground).toHaveBeenCalledWith("bg-stage3-2")
  })

  it("renders Step 4 composition controls and Variation Workspace in light-mode cards with clear active emphasis", () => {
    const variations = buildFourPresetVariations({
      config: baseConfig,
      generatedCopy: sampleCopy,
      baseEditableCopy: sampleEditableCopy,
      generatedBackgrounds: [bgOne, bgTwo],
      selectedBackgroundId: bgOne.id
    })
    const active = variations[0]
    const styling = {
      ...resolveInitialCompositionStyling(sampleCopy),
      ...active.styling
    }

    const compose = render(
      <AdStudioComposeStep
        config={baseConfig}
        generatedCopy={sampleCopy}
        editableCopy={sampleEditableCopy}
        editableBadgeText="20% OFF"
        productImage={{
          ...initialAsset,
          dataUrl: sampleDataUrl,
          name: "lamp-cutout.png",
          size: 24576,
          width: 600,
          height: 600,
          hasAlpha: true
        }}
        logoImage={initialAsset}
        compositionStyling={styling}
        compositionInput={null}
        compositionInputError={null}
        exportFormat="png"
        exportQuality={0.92}
        isExporting={false}
        exportError={null}
        lastExportResult={{
          format: "png",
          mimeType: "image/png",
          fileName: "aero-studio-lamp.png",
          byteSize: 49152,
          dimensions: { width: 1080, height: 1080 },
          exportedAt: "2026-12-04T10:05:00.000Z"
        }}
        showInlinePreview={false}
        variations={variations}
        activeVariationId={active.id}
        activeVariationName={active.name}
        generatedBackgrounds={[bgOne, bgTwo]}
        selectedBackground={bgOne}
        lastBatchExportSummary={{
          exportedCount: 2,
          failedCount: 0,
          exportedAt: "2026-12-04T10:06:00.000Z",
          results: [
            {
              variationId: variations[0].id,
              variationName: variations[0].name,
              fileName: "var-1.png",
              success: true
            },
            {
              variationId: variations[1].id,
              variationName: variations[1].name,
              fileName: "var-2.png",
              success: true
            }
          ]
        }}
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
        onPrevStep={jest.fn()}
      />
    )

    assertNoDarkOrLegacyClasses(compose.container)

    expect(compose.getByTestId("active-variation-badge").textContent).toContain(
      active.name
    )
    expect(
      compose.getByText(new RegExp(`4 \\/ ${MAX_AD_VARIATIONS}`))
    ).toBeTruthy()
    expect(
      compose.getByTestId("variation-manager-active-badge").textContent
    ).toContain(active.name)

    const activeCard = compose.getByTestId(`variation-card-${active.id}`)
    const inactiveCard = compose.getByTestId(
      `variation-card-${variations[1].id}`
    )
    expect(activeCard.className).toContain("border-brand-gold")
    expect(inactiveCard.className).not.toContain("border-brand-gold")
    expect(within(activeCard).getByText("Active")).toBeTruthy()

    // Ensure MAX_AD_VARIATIONS limit guard still renders disabled state when maxed out
    const maxList = Array.from({ length: MAX_AD_VARIATIONS }, (_, idx) => {
      const template = variations[idx % variations.length]
      return {
        ...template,
        id: idx < variations.length ? template.id : `v-${idx + 1}`,
        name: idx < variations.length ? template.name : `Extra ${idx + 1}`
      }
    })
    const maxedManager = render(
      <AdVariationManager
        variations={maxList}
        activeVariationId={active.id}
        config={baseConfig}
        productImage={initialAsset}
        logoImage={initialAsset}
        generatedBackgrounds={[bgOne]}
        selectedBackground={bgOne}
        exportFormat="png"
        exportQuality={0.92}
        isExporting={false}
        onSelectVariation={jest.fn()}
        onGeneratePresetVariations={jest.fn()}
        onAddVariation={jest.fn().mockReturnValue(null)}
        onRenameVariation={jest.fn().mockReturnValue(true)}
        onDeleteVariation={jest.fn().mockReturnValue(true)}
        onRestoreVariation={jest.fn()}
      />
    )
    assertNoDarkOrLegacyClasses(maxedManager.container)
    const limitBtn = maxedManager.getByRole("button", {
      name: new RegExp(`Limit Reached \\(${MAX_AD_VARIATIONS}\\)`)
    }) as HTMLButtonElement
    expect(limitBtn.disabled).toBe(true)
  })
})
