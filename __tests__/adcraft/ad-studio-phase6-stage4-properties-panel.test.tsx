import React from "react"
import { act, fireEvent, render, within } from "@testing-library/react"
import { AdStudio } from "@/components/adcraft/ad-studio"
import { AdStudioConfigStep } from "@/components/adcraft/ad-studio-config-step"
import { AdStudioCopyStep } from "@/components/adcraft/ad-studio-copy-step"
import { AdStudioVisualStep } from "@/components/adcraft/ad-studio-visual-step"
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
  GeneratedAdCopy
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

const baseConfig: AdStudioConfig = {
  ...initialStudioConfig,
  productName: "Aero Desk Lamp",
  productDescription: "Machined anodized aluminum lamp with daylight optics.",
  brandName: "Lumina",
  callToAction: "Shop Now",
  productFeatures: ["Stepless dimming control with glare-free aluminum diffuser"]
}

const sampleCopy: GeneratedAdCopy = {
  headline: "Architectural Daylight Clarity",
  primaryText: "Precision lighting designed for studio workspaces.",
  description: "Calibrated warm daylight output.",
  callToAction: "Shop Now",
  visualDirection: "Minimal stone pedestal in morning light.",
  backgroundPrompt:
    "Minimalist pale travertine architectural desk surface in soft studio daylight",
  suggestedLayout: {
    textPlacement: "bottom",
    productPlacement: "center",
    colorPaletteSuggestion: ["#C49A52", "#4779B8"]
  },
  headlineAlternatives: ["Architectural Daylight Clarity", "Focus Lit Cleanly"]
}

const sampleEditableCopy: EditableAdCopy = {
  headline: sampleCopy.headline,
  primaryText: sampleCopy.primaryText,
  description: sampleCopy.description,
  callToAction: sampleCopy.callToAction,
  backgroundPrompt: sampleCopy.backgroundPrompt
}

const sampleBackground: GeneratedBackgroundItem = {
  id: "bg-stage4-1",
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
  const nodes = [container, ...Array.from(container.querySelectorAll<HTMLElement>("*"))]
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

describe("Phase 6 Stage 4 — Right Properties & Generation Panel Refinement", () => {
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
              promptLength: 30
            }
          }
        })
      } as Response
    })
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it("establishes a clear Right Properties header, step indicator, and subtitle synced across Steps 1–4 in AdStudio", async () => {
    const studio = render(<AdStudio workspaceId="ws-stage4" />)
    const propertiesPanel = studio.getByTestId("ad-studio-properties-panel")

    expect(within(propertiesPanel).getByText("Properties & Controls")).toBeTruthy()
    expect(within(propertiesPanel).getByText("Step 1 of 4")).toBeTruthy()
    const step1Heading = within(propertiesPanel).getByRole("heading", {
      level: 2,
      name: "Step 1: Configuration & Assets"
    })
    expect(step1Heading.getAttribute("tabindex")).toBe("-1")
    expect(
      within(propertiesPanel).getByText("Product details, format & assets")
    ).toBeTruthy()

    // Advance Step 1 -> Step 2 -> Generate Copy -> Step 3 -> Generate Visual -> Step 4
    fireEvent.change(studio.getByLabelText(/Product Name/i), {
      target: { value: "Aero Desk Lamp" }
    })
    fireEvent.change(studio.getByLabelText(/Product Description/i), {
      target: { value: "Warm studio desk luminaire." }
    })
    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Copy Generation/i })
    )
    expect(
      within(propertiesPanel).getByRole("heading", {
        level: 2,
        name: "Step 2: Ad Copy Generation"
      })
    ).toBeTruthy()
    expect(
      within(propertiesPanel).getByText("Cloudflare Workers AI structured copy")
    ).toBeTruthy()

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
    expect(
      within(propertiesPanel).getByRole("heading", {
        level: 2,
        name: "Step 3: Background Generation"
      })
    ).toBeTruthy()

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
    expect(
      within(propertiesPanel).getByRole("heading", {
        level: 2,
        name: "Step 4: Composition & Export"
      })
    ).toBeTruthy()
    expect(
      within(propertiesPanel).getByText("Edit copy, layout, styling & export")
    ).toBeTruthy()
    expect(within(propertiesPanel).getByTestId("step4-context-bar")).toBeTruthy()

    assertLightModeTokens(propertiesPanel)
  })

  it("refines Step 1 format grid, wrapping validation errors, and feature chip overflow handling", () => {
    const view = render(
      <AdStudioConfigStep
        config={baseConfig}
        productImage={initialAsset}
        logoImage={initialAsset}
        validationErrors={{
          productName: "Product name cannot contain invalid control characters or exceed bounds"
        }}
        onConfigChange={jest.fn()}
        onProductImageSelect={jest.fn().mockResolvedValue(true)}
        onProductImageRemove={jest.fn()}
        onLogoImageSelect={jest.fn().mockResolvedValue(true)}
        onLogoImageRemove={jest.fn()}
        onContinue={jest.fn()}
      />
    )

    assertLightModeTokens(view.container)

    const formatGrid = view
      .getByRole("button", { name: /1080×1080/i })
      .parentElement as HTMLElement
    expect(formatGrid.className).toContain("ad-prop-format-grid")
    expect(formatGrid.className).not.toContain("sm:grid-cols-4")

    const errAlert = view.getByRole("alert")
    expect(errAlert.className).toContain("break-words")
    expect(view.getByLabelText(/Product Name/i).getAttribute("aria-invalid")).toBe(
      "true"
    )
  })

  it("preserves Step 2 Cloudflare Primary / Gemini Backup / Template Non-AI hierarchy, readable diagnostics, and settings separation", () => {
    const onCopyProviderChange = jest.fn()
    const errorView = render(
      <AdStudioCopyStep
        workspaceId="ws-stage4"
        config={baseConfig}
        copyProvider="cloudflare"
        copyModel="@cf/meta/llama-3.1-8b-instruct-fp8"
        generatedCopy={null}
        editableCopy={sampleEditableCopy}
        isGeneratingCopy={false}
        copyGenerationError="Upstream Cloudflare timeout during generation"
        copyGenerationErrorDetails={{
          message: "Upstream Cloudflare timeout during generation",
          provider: "cloudflare",
          modelId: "@cf/meta/llama-3.1-8b-instruct-fp8",
          requestId: "req-stage4-long-identifier-12345",
          providerErrorCode: "UPSTREAM_TIMEOUT",
          retryCount: 1,
          providerReason: "Upstream gateway exceeded 30s response budget."
        }}
        isCopyStale={false}
        onCopyProviderChange={onCopyProviderChange}
        onCopyModelChange={jest.fn()}
        onCopyFieldChange={jest.fn()}
        onSelectHeadlineAlternative={jest.fn()}
        onSelectCopyAlternative={jest.fn()}
        onGenerateCopy={jest.fn().mockResolvedValue(true)}
        onPrevStep={jest.fn()}
        onNextStep={jest.fn()}
      />
    )

    assertLightModeTokens(errorView.container)

    const providerRadio = errorView.getByRole("radio", {
      name: /Cloudflare Workers AI/i
    }) as HTMLInputElement
    expect(providerRadio.checked).toBe(true)
    const providerGrid = providerRadio.closest("label")!.parentElement as HTMLElement
    expect(providerGrid.className).toContain("grid-cols-1")
    expect(providerGrid.className).not.toContain("sm:grid-cols-3")

    expect(
      errorView.getByRole("button", { name: /Use Backup: Google Gemini/i })
    ).toBeTruthy()
    expect(
      errorView.getByRole("button", { name: /Use Template Draft \(Non-AI\)/i })
    ).toBeTruthy()
    expect(errorView.getByText(/Request ID: req-stage4-long-identifier-12345/)).toBeTruthy()
    errorView.unmount()

    const reviewView = render(
      <AdStudioCopyStep
        workspaceId="ws-stage4"
        config={baseConfig}
        copyProvider="cloudflare"
        copyModel="@cf/meta/llama-3.1-8b-instruct-fp8"
        generatedCopy={sampleCopy}
        generatedCopyMeta={{
          provider: "cloudflare",
          model: "@cf/meta/llama-3.1-8b-instruct-fp8",
          source: "ai"
        }}
        editableCopy={sampleEditableCopy}
        isGeneratingCopy={false}
        copyGenerationError={null}
        isCopyStale={false}
        onCopyProviderChange={jest.fn()}
        onCopyModelChange={jest.fn()}
        onCopyFieldChange={jest.fn()}
        onSelectHeadlineAlternative={jest.fn()}
        onSelectCopyAlternative={jest.fn()}
        onGenerateCopy={jest.fn().mockResolvedValue(true)}
        onPrevStep={jest.fn()}
        onNextStep={jest.fn()}
      />
    )

    assertLightModeTokens(reviewView.container)
    expect(reviewView.getByText("Editable Ad Copy Fields")).toBeTruthy()
    expect(reviewView.getByText("Read-only reference")).toBeTruthy()
    expect(reviewView.getByText("Live Blueprint Synced")).toBeTruthy()
    expect(reviewView.getByLabelText(/Cloudflare Copy Model/i)).toBeTruthy()
  })

  it("refines Step 3 capability-aware provider/model grids and long-prompt editing without dropping Stability/Cloudflare gating", () => {
    const stabilityView = render(
      <AdStudioVisualStep
        workspaceId="ws-stage4"
        config={baseConfig}
        backgroundPrompt={sampleCopy.backgroundPrompt}
        visualProvider="stability"
        visualModel="stability-image-ultra"
        negativePrompt=""
        visualSeed=""
        generatedBackgrounds={[sampleBackground]}
        selectedBackground={sampleBackground}
        isGeneratingVisual={false}
        visualGenerationError={null}
        visualFieldErrors={{}}
        isVisualPromptStale={false}
        isVisualFormatStale={false}
        isVisualStale={false}
        staleVisualAcknowledged={false}
        onBackgroundPromptChange={jest.fn()}
        onVisualProviderChange={jest.fn()}
        onVisualModelChange={jest.fn()}
        onNegativePromptChange={jest.fn()}
        onVisualSeedChange={jest.fn()}
        onGenerateVisual={jest.fn().mockResolvedValue(true)}
        onSelectBackground={jest.fn()}
        onRevertPromptToSelected={jest.fn()}
        onAcknowledgeStaleVisual={jest.fn()}
        onPrevStep={jest.fn()}
        onNextStep={jest.fn()}
      />
    )

    assertLightModeTokens(stabilityView.container)
    const promptTextarea = stabilityView.getByLabelText(
      /Background Generation Prompt/i
    )
    expect(promptTextarea.className).toContain("min-h-[104px]")
    expect(
      stabilityView.getByRole("button", {
        name: /Advanced Generation Options \(Negative Prompt & Seed\)/i
      })
    ).toBeTruthy()
    stabilityView.unmount()

    const cloudflareView = render(
      <AdStudioVisualStep
        workspaceId="ws-stage4"
        config={baseConfig}
        backgroundPrompt={sampleCopy.backgroundPrompt}
        visualProvider="cloudflare"
        visualModel="@cf/black-forest-labs/flux-2-klein-9b"
        negativePrompt=""
        visualSeed=""
        generatedBackgrounds={[]}
        selectedBackground={null}
        isGeneratingVisual={false}
        visualGenerationError={null}
        visualFieldErrors={{}}
        isVisualPromptStale={false}
        isVisualFormatStale={false}
        isVisualStale={false}
        staleVisualAcknowledged={false}
        onBackgroundPromptChange={jest.fn()}
        onVisualProviderChange={jest.fn()}
        onVisualModelChange={jest.fn()}
        onNegativePromptChange={jest.fn()}
        onVisualSeedChange={jest.fn()}
        onGenerateVisual={jest.fn().mockResolvedValue(true)}
        onSelectBackground={jest.fn()}
        onRevertPromptToSelected={jest.fn()}
        onAcknowledgeStaleVisual={jest.fn()}
        onPrevStep={jest.fn()}
        onNextStep={jest.fn()}
      />
    )

    expect(
      cloudflareView.queryByRole("button", {
        name: /Advanced Generation Options \(Negative Prompt & Seed\)/i
      })
    ).toBeNull()
    expect(
      cloudflareView.getByText(/@cf\/black-forest-labs\/flux-2-klein-9b/)
    ).toBeTruthy()
  })

  it("refines Step 4 context strip, flattened product integration groups, and export controls without duplicating Canvas or Variation Manager", () => {
    const variations = buildFourPresetVariations({
      config: baseConfig,
      generatedCopy: sampleCopy,
      baseEditableCopy: sampleEditableCopy,
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    })
    const active = variations[0]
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
          size: 16384,
          width: 400,
          height: 400,
          hasAlpha: true
        }}
        logoImage={initialAsset}
        compositionStyling={{
          ...resolveInitialCompositionStyling(sampleCopy),
          ...active.styling
        }}
        compositionInput={null}
        compositionInputError={null}
        exportFormat="png"
        exportQuality={0.92}
        isExporting={false}
        exportError={null}
        lastExportResult={null}
        showInlinePreview={false}
        showInlineVariations={false}
        variations={variations}
        activeVariationId={active.id}
        activeVariationName={active.name}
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
        onExportAllVariations={jest.fn()}
        onPrevStep={jest.fn()}
      />
    )

    assertLightModeTokens(compose.container)

    expect(compose.getByTestId("step4-context-bar")).toBeTruthy()
    expect(compose.getByText("Edit, Refine & Export Advertisement")).toBeTruthy()
    expect(compose.queryByTestId("ad-canvas-preview")).toBeNull()
    expect(compose.queryByTestId("ad-variation-manager")).toBeNull()
    expect(
      compose.getByRole("button", { name: /Export All \(4\)/i })
    ).toBeTruthy()
    expect(
      compose.getByRole("button", { name: /Export & Download Advertisement/i })
    ).toBeTruthy()
  })
})
