import fs from "fs"
import path from "path"
import React from "react"
import { act, fireEvent, render, within } from "@testing-library/react"
import { Dashboard } from "@/components/ui/dashboard"
import { AdStudio } from "@/components/adcraft/ad-studio"
import { AdVariationManager } from "@/components/adcraft/ad-variation-manager"
import { ChatbotUIContext } from "@/context/context"
import { buildFourPresetVariations } from "@/lib/adcraft/composition-helpers"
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
  }),
  usePathname: () => "/ws-phase6-2-1/studio",
  useSearchParams: () => new URLSearchParams()
}))

jest.mock("../../components/chat/chat-hooks/use-select-file-handler", () => ({
  useSelectFileHandler: () => ({
    filesToAccept: ".png,.jpg",
    handleSelectDeviceFile: jest.fn()
  })
}))

jest.mock("../../components/sidebar/sidebar-switcher", () => ({
  SidebarSwitcher: () => <div data-testid="mock-switcher" />
}))

jest.mock("../../components/sidebar/sidebar-content", () => ({
  SidebarContent: () => <div data-testid="mock-sidebar-content" />
}))

jest.mock("../../components/utility/workspace-switcher", () => ({
  WorkspaceSwitcher: () => <div data-testid="mock-workspace-switcher" />
}))

jest.mock("../../components/workspace/workspace-settings", () => ({
  WorkspaceSettings: () => <div data-testid="mock-workspace-settings" />
}))

function createMockMatchMedia(initialMatches: boolean) {
  let matches = initialMatches
  return {
    matchMediaFn: jest.fn().mockImplementation(() => ({
      get matches() {
        return matches
      },
      media: "(max-width: 767px)",
      onchange: null,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      addListener: jest.fn(),
      removeListener: jest.fn(),
      dispatchEvent: jest.fn()
    })),
    setMatches(next: boolean) {
      matches = next
    }
  }
}

const samplePngDataUrl =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

const baseConfig: AdStudioConfig = {
  ...initialStudioConfig,
  productName: "Apex Acoustic Stand",
  productDescription: "CNC billet isolation monitor riser."
}

const sampleCopy: GeneratedAdCopy = {
  headline: "Studio Acoustics Elevated",
  primaryText: "Decouple desk resonance with precision anodized aluminum.",
  description: "Engineered for mixing and mastering rooms.",
  callToAction: "Shop Now",
  visualDirection: "Minimal architectural studio surface.",
  backgroundPrompt: "Warm concrete studio tabletop in soft daylight",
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

const bgPrimary: GeneratedBackgroundItem = {
  id: "bg-1",
  providerUsed: "stability",
  modelUsed: "stability-image-ultra",
  promptUsed: sampleCopy.backgroundPrompt,
  negativePromptUsed: "",
  formatUsed: "square",
  width: 1080,
  height: 1080,
  aspectRatio: "1:1",
  stabilityAspectRatio: "1:1",
  generatedAt: "2026-12-08T11:30:00Z",
  visual: {
    base64: samplePngDataUrl.split(",")[1],
    format: "png",
    dataUrl: samplePngDataUrl,
    aspectRatio: "1:1",
    finishReason: "SUCCESS",
    width: 1080,
    height: 1080
  }
}

const bgSecondary: GeneratedBackgroundItem = {
  ...bgPrimary,
  id: "bg-2",
  providerUsed: "cloudflare",
  modelUsed: "@cf/black-forest-labs/flux-2-klein-9b"
}

function renderStudioInDashboard() {
  const contextValue = {
    selectedWorkspace: { id: "ws-phase6-2-1", name: "Phase 6.2.1 Workspace" },
    folders: [],
    chats: [],
    presets: [],
    prompts: [],
    files: [],
    collections: [],
    assistants: [],
    tools: [],
    models: [],
    profile: null
  } as any

  return render(
    <ChatbotUIContext.Provider value={contextValue}>
      <Dashboard>
        <AdStudio workspaceId="ws-phase6-2-1" />
      </Dashboard>
    </ChatbotUIContext.Provider>
  )
}

async function advanceStudioToStep4(studio: ReturnType<typeof render>) {
  fireEvent.change(studio.getByLabelText(/Product Name/i), {
    target: { value: "Apex Acoustic Stand" }
  })
  fireEvent.change(studio.getByLabelText(/Product Description/i), {
    target: { value: "CNC billet isolation monitor riser." }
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

describe("Phase 6.2.1 — Step 4 Composition, Compact Dock & Immediate Export Refinement", () => {
  const originalFetch = global.fetch
  const originalMatchMedia = window.matchMedia
  const originalInnerWidth = window.innerWidth

  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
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
      format: "png",
      mimeType: "image/png",
      renderedAt: "2026-12-08T11:30:00Z"
    })
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 1920
    })
    window.matchMedia = createMockMatchMedia(false).matchMediaFn as any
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
                generatedAt: "2026-12-08T11:30:00Z"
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
              base64: samplePngDataUrl.split(",")[1],
              dataUrl: samplePngDataUrl,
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
              generatedAt: "2026-12-08T11:30:00Z",
              promptLength: 45
            }
          }
        })
      } as Response
    })
  })

  afterEach(() => {
    global.fetch = originalFetch
    window.matchMedia = originalMatchMedia
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: originalInnerWidth
    })
  })

  it("enlarges Step 4 artboard budget and sets compact horizontal Dock tile widths in CSS", () => {
    const globalsCss = fs.readFileSync(
      path.join(process.cwd(), "app/[locale]/globals.css"),
      "utf8"
    )

    expect(globalsCss).toContain("--ad-artboard-max-h: clamp(220px, 42dvh, 430px);")
    expect(globalsCss).toContain("max-width: min(380px, 100%, var(--ad-artboard-max-h));")
    expect(globalsCss).toContain(
      "max-width: min(340px, 100%, calc(var(--ad-artboard-max-h) * 0.8));"
    )
    expect(globalsCss).toContain("flex: 0 0 276px;")
    expect(globalsCss).toContain("flex: 0 0 292px;")
  })

  it("places Export Edited Advertisement immediately below Step 4 Context Bar without duplicating export buttons", async () => {
    const view = renderStudioInDashboard()
    await advanceStudioToStep4(view)

    const propertiesPane = view.getByTestId("ad-studio-properties-panel")
    expect(propertiesPane.className).toContain("ad-properties-pane")

    const contextBar = within(propertiesPane).getByTestId("step4-context-bar")
    const exportCard = within(propertiesPane).getByTestId("step4-export-card")
    const copySectionHeading = within(propertiesPane).getByText(
      /Advertisement Copy & Messaging/i
    )

    // DOM order: step4-context-bar -> step4-export-card -> Customization cards
    expect(
      contextBar.compareDocumentPosition(exportCard) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(
      exportCard.compareDocumentPosition(copySectionHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()

    // Single Export & Download button + Format + Compression Quality all present in exportCard
    const exportBtns = view.getAllByRole("button", {
      name: /Export & Download Advertisement/i
    })
    expect(exportBtns).toHaveLength(1)
    expect(within(exportCard).getByLabelText(/Export Image Format/i)).toBeTruthy()
    expect(within(exportCard).getByLabelText(/Compression Quality/i)).toBeTruthy()
    expect(within(exportCard).getByText(/1080 × 1080 px/i)).toBeTruthy()
  })

  it("renders compact horizontal Dock tiles cleanly for 1, 3, and 8 variations while keeping all actions accessible", () => {
    const fourPresets = buildFourPresetVariations({
      config: baseConfig,
      generatedCopy: sampleCopy,
      baseEditableCopy: sampleEditableCopy,
      generatedBackgrounds: [bgPrimary, bgSecondary],
      selectedBackgroundId: bgPrimary.id
    })

    const managerProps = {
      activeVariationId: fourPresets[0].id,
      config: baseConfig,
      productImage: initialAsset,
      logoImage: initialAsset,
      generatedBackgrounds: [bgPrimary, bgSecondary],
      selectedBackground: bgPrimary,
      exportFormat: "png" as const,
      exportQuality: 0.92,
      isExporting: false,
      copyProvider: "cloudflare" as const,
      onSelectVariation: jest.fn(),
      onGeneratePresetVariations: jest.fn(),
      onAddVariation: jest.fn().mockReturnValue(null),
      onRenameVariation: jest.fn().mockReturnValue(true),
      onDeleteVariation: jest.fn().mockReturnValue(true),
      onRestoreVariation: jest.fn(),
      onVariationBackgroundChange: jest.fn(),
      onRegenerateVariationCopyAI: jest.fn().mockResolvedValue(true),
      onExportVariation: jest.fn().mockResolvedValue(true),
      onExportAllVariations: jest.fn().mockResolvedValue(true)
    }

    // 1 variation case
    const singleView = render(
      <AdVariationManager variations={[fourPresets[0]]} {...managerProps} />
    )
    expect(singleView.getByTestId("variation-comparison-grid").children).toHaveLength(1)
    const singleThumb = singleView.getByTestId(`variation-thumb-${fourPresets[0].id}`)
    expect(singleThumb.className).toContain("w-[68px]")
    expect(
      singleView.getByRole("combobox", {
        name: `Background for ${fourPresets[0].name}`
      })
    ).toBeTruthy()
    expect(
      singleView.getByRole("button", { name: `Rename ${fourPresets[0].name}` })
    ).toBeTruthy()
    expect(
      singleView.getByRole("button", { name: `Restore ${fourPresets[0].name}` })
    ).toBeTruthy()
    expect(
      singleView.getByRole("button", { name: `Export ${fourPresets[0].name}` })
    ).toBeTruthy()
    expect(
      singleView.getByRole("button", { name: `Delete ${fourPresets[0].name}` })
    ).toBeTruthy()
    expect(
      singleView.getByRole("combobox", { name: /New variation preset mode/i })
    ).toBeTruthy()
    expect(
      singleView.getByRole("button", { name: /Add Variation/i })
    ).toBeTruthy()
    expect(
      singleView.getByRole("button", { name: /Generate 4 Preset Variations/i })
    ).toBeTruthy()
    singleView.unmount()

    // 3 variations case + Export All button visible
    const threeView = render(
      <AdVariationManager variations={fourPresets.slice(0, 3)} {...managerProps} />
    )
    expect(threeView.getByTestId("variation-comparison-grid").children).toHaveLength(3)
    expect(threeView.getByRole("button", { name: /Export All \(3\)/i })).toBeTruthy()
    threeView.unmount()

    // 8 variations case (max capacity) + story format compact width guard
    const eightVariations = [
      ...fourPresets,
      ...fourPresets.map((v, i) => ({
        ...v,
        id: `${v.id}-copy-${i}`,
        name: `${v.name} Extra ${i + 1}`
      }))
    ]
    const eightView = render(
      <AdVariationManager
        variations={eightVariations}
        {...managerProps}
        config={{ ...baseConfig, format: "story" }}
      />
    )
    expect(eightView.getByTestId("variation-comparison-grid").children).toHaveLength(
      MAX_AD_VARIATIONS
    )
    expect(eightView.getByTestId(`variation-thumb-${fourPresets[0].id}`).className).toContain(
      "w-[48px]"
    )
    expect(
      eightView.getByRole("button", { name: /Limit Reached \(8\)/i })
    ).toBeTruthy()
  })

  it("keeps Step 4 Dock single-instance and Export reachable on 390px mobile with Sheet navigation", async () => {
    window.matchMedia = createMockMatchMedia(true).matchMediaFn as any
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 390
    })

    const view = renderStudioInDashboard()
    await advanceStudioToStep4(view)

    expect(view.getAllByTestId("ad-variation-manager")).toHaveLength(1)
    expect(view.getByTestId("step4-export-card")).toBeTruthy()
    expect(
      view.getByTestId("ad-studio-scroll-container").className
    ).toContain("overflow-y-auto")

    fireEvent.click(view.getByRole("button", { name: "Open sidebar" }))
    expect(view.getByRole("dialog")).toBeTruthy()
    fireEvent.click(view.getByRole("button", { name: "Close sidebar" }))
  })
})
