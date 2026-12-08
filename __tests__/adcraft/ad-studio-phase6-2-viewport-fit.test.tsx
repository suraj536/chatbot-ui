import fs from "fs"
import path from "path"
import React from "react"
import { act, fireEvent, render, within } from "@testing-library/react"
import { Dashboard } from "@/components/ui/dashboard"
import { AdStudio } from "@/components/adcraft/ad-studio"
import { AdCanvasPreview } from "@/components/adcraft/ad-canvas-preview"
import { ChatbotUIContext } from "@/context/context"
import { AD_FORMATS, MAX_AD_VARIATIONS } from "@/types/adcraft"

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
  usePathname: () => "/ws-phase6-2/studio",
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

function renderStudioInDashboard(workspaceName = "Phase 6.2 Workspace") {
  const contextValue = {
    selectedWorkspace: { id: "ws-phase6-2", name: workspaceName },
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
        <AdStudio workspaceId="ws-phase6-2" />
      </Dashboard>
    </ChatbotUIContext.Provider>
  )
}

async function advanceStudioToStep4(studio: ReturnType<typeof render>) {
  fireEvent.change(studio.getByLabelText(/Product Name/i), {
    target: { value: "Horizon Monitor Light" }
  })
  fireEvent.change(studio.getByLabelText(/Product Description/i), {
    target: {
      value: "Glare-free asymmetric optical task bar for dual displays."
    }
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

describe("Phase 6.2 — Viewport-Fit Workspace & Vertical Space Optimization", () => {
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
      renderedAt: "2026-12-08T11:00:00Z"
    })
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 1440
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
              copy: {
                headline: "Viewport-Fit Lighting",
                primaryText: "Balanced daylight ergonomics across monitors.",
                description: "Flicker-free asymmetrical task illumination",
                callToAction: "Shop Now",
                visualDirection: "Minimal aluminum desk setup",
                backgroundPrompt: "Warm architectural desk workspace in daylight",
                suggestedLayout: {
                  textPlacement: "bottom",
                  productPlacement: "center"
                }
              },
              metadata: {
                provider: "cloudflare",
                model: "@cf/meta/llama-3.1-8b-instruct-fp8",
                generatedAt: "2026-12-08T11:00:00Z"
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
              generatedAt: "2026-12-08T11:00:00Z",
              promptLength: 42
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

  it("defines CSS viewport-fit locking, independent scrolling panes, proportional artboards, and horizontal Dock rules", () => {
    const globalsCss = fs.readFileSync(
      path.join(process.cwd(), "app/[locale]/globals.css"),
      "utf8"
    )

    // Parent shell & Studio container height lock rules (valid container hierarchy: shell -> .ad-studio-container)
    expect(globalsCss).toContain("container-name: ad-studio-shell;")
    expect(globalsCss).toContain("@media (min-height: 620px)")
    expect(globalsCss).toContain("@container ad-studio-shell (min-width: 992px)")
    expect(globalsCss).toContain("container-name: ad-canvas;")

    // Independent vertical scrolling panes with min-height: 0 and focus scroll-padding
    expect(globalsCss).toContain(".ad-left-rail-body")
    expect(globalsCss).toContain(".ad-canvas-body")
    expect(globalsCss).toContain(".ad-properties-pane")
    expect(globalsCss).toContain("scroll-padding-block: 0.75rem;")
    expect(globalsCss).toContain("overflow-y: auto;")
    expect(globalsCss).toContain("position: relative;")
    expect(globalsCss).toContain("flex: 1 1 0%;")

    // Mid-width desktop split constrains Properties independently without compressing Canvas
    expect(globalsCss).toContain(
      "@container ad-studio (min-width: 720px) and (max-width: 959px)"
    )
    expect(globalsCss).toContain("max-height: clamp(320px, 60dvh, 720px);")

    // Artboard proportional scaling preserves aspect ratios without distortion and distinguishes compact Dock cards
    expect(globalsCss).toContain(
      '.ad-studio-container[data-has-dock="true"]'
    )
    expect(globalsCss).toContain(
      '.ad-artboard-frame[data-compact="false"][data-format="square"]'
    )
    expect(globalsCss).toContain(
      '.ad-artboard-frame[data-compact="false"][data-format="portrait"]'
    )
    expect(globalsCss).toContain(
      '.ad-artboard-frame[data-compact="false"][data-format="story"]'
    )
    expect(globalsCss).toContain(
      '.ad-artboard-frame[data-compact="false"][data-format="landscape"]'
    )

    // Dock uses compact horizontal overflow strip on wide containers
    expect(globalsCss).toContain("overflow-x: auto;")
    expect(globalsCss).toContain("scroll-snap-type: x proximity;")
  })

  it("wires viewport-fit shell, independent panes, proportional artboards, and collapsed preview behavior without duplicate toolbars", () => {
    const view = renderStudioInDashboard()

    const scrollContainer = view.getByTestId("ad-studio-scroll-container")
    expect(scrollContainer.className).toContain("ad-studio-shell")
    expect(scrollContainer.className).toContain("overflow-y-auto")
    expect(scrollContainer.className).toContain("overflow-x-hidden")

    const studioContainer = scrollContainer.firstElementChild as HTMLElement
    expect(studioContainer.className).toContain("ad-studio-container")
    expect(studioContainer.getAttribute("data-has-dock")).toBe("false")

    // Single Studio header toolbar remains concise with expected controls
    const headers = view.getAllByRole("banner", {
      name: "Studio workspace header"
    })
    expect(headers).toHaveLength(1)
    expect(within(headers[0]).getByRole("button", { name: /Back to Chat/i })).toBeTruthy()
    expect(within(headers[0]).getByRole("button", { name: /Reset Studio/i })).toBeTruthy()

    // Left Rail, Central Canvas, and Properties panes carry phase 6.2 layout hooks
    const leftRail = view.getByTestId("ad-studio-left-rail")
    expect(leftRail.className).toContain("ad-left-rail-shell")
    expect(leftRail.querySelector(".ad-left-rail-card")).toBeTruthy()
    expect(leftRail.querySelector(".ad-left-rail-body")).toBeTruthy()

    const canvasMain = view.getByRole("main", {
      name: "Creative artboard preview"
    })
    expect(canvasMain.className).toContain("ad-canvas-pane")
    expect(canvasMain.className).toContain("ad-canvas-container")
    expect(canvasMain.querySelector(".ad-canvas-card")).toBeTruthy()
    expect(canvasMain.querySelector(".ad-canvas-meta-grid")).toBeTruthy()

    const propertiesPane = view.getByTestId("ad-studio-properties-panel")
    expect(propertiesPane.className).toContain("ad-properties-pane")
    expect(propertiesPane.className).toContain("ad-properties-container")

    // Draft blueprint frame tracks format and non-compact flag; switching formats updates data-format
    const blueprintFrame = view.getByTestId("studio-blueprint-frame")
    expect(blueprintFrame.className).toContain("ad-artboard-frame")
    expect(blueprintFrame.getAttribute("data-compact")).toBe("false")
    expect(blueprintFrame.getAttribute("data-format")).toBe("square")

    fireEvent.click(view.getByRole("button", { name: /Story \/ Reel \(9:16\)/i }))
    expect(blueprintFrame.getAttribute("data-format")).toBe("story")
    expect(blueprintFrame.className).toContain("aspect-[9/16]")

    // Collapsing preview leaves header-only footprint via data-collapsed="true" (CSS display: none)
    const togglePreviewBtn = within(canvasMain).getByRole("button", {
      name: /Hide preview/i
    })
    fireEvent.click(togglePreviewBtn)
    const canvasBody = canvasMain.querySelector(".ad-canvas-body") as HTMLElement
    expect(canvasBody.getAttribute("data-collapsed")).toBe("true")
    expect(
      within(canvasMain)
        .getByRole("button", { name: /Show preview/i })
        .getAttribute("aria-expanded")
    ).toBe("false")
  })

  it("distinguishes non-compact Canvas Preview from compact Dock thumbnails via data-compact attributes", () => {
    const baseInput = {
      format: "portrait" as const,
      backgroundImage: samplePngDataUrl,
      headline: "Ergonomic Light",
      primaryText: "Bright daylight illumination.",
      description: "Aluminum chassis",
      callToAction: "Order Now",
      styling: {
        textPlacement: "bottom" as const,
        productPlacement: "center" as const,
        textAlign: "left" as const,
        primaryColor: "#1F2937",
        accentColor: "#2563EB",
        textColor: "dark" as const
      },
      outputFormat: "png" as const,
      quality: 0.92
    }

    const fullView = render(<AdCanvasPreview compositionInput={baseInput} />)
    const fullFrame = fullView.getByTestId("ad-canvas-aspect-frame")
    expect(fullFrame.className).toContain("ad-artboard-frame")
    expect(fullFrame.getAttribute("data-compact")).toBe("false")
    expect(fullFrame.getAttribute("data-format")).toBe("portrait")
    fullView.unmount()

    const compactView = render(
      <AdCanvasPreview compositionInput={baseInput} compact />
    )
    const compactFrame = compactView.getByTestId("ad-canvas-aspect-frame")
    expect(compactFrame.getAttribute("data-compact")).toBe("true")
    expect(compactFrame.getAttribute("data-format")).toBe("portrait")
  })

  it("activates compact horizontal Dock strip on Step 4 up to MAX_AD_VARIATIONS (8) while preserving workflow and CRUD actions", async () => {
    const view = renderStudioInDashboard()
    const scrollContainer = view.getByTestId("ad-studio-scroll-container")
    const studioContainer = scrollContainer.firstElementChild as HTMLElement

    // Dock absent on Steps 1-3 -> data-has-dock="false"
    expect(studioContainer.getAttribute("data-has-dock")).toBe("false")
    expect(view.queryByTestId("ad-studio-variation-dock")).toBeNull()

    await advanceStudioToStep4(view)

    // Dock active on Step 4 -> single AdVariationManager + compact preview cards + data-has-dock="true"
    expect(studioContainer.getAttribute("data-has-dock")).toBe("true")
    const managers = view.getAllByTestId("ad-variation-manager")
    expect(managers).toHaveLength(1)

    await act(async () => {
      fireEvent.click(
        view.getByRole("button", { name: /Generate 4 Preset Variations/i })
      )
    })

    // Add up to 8 total variations (max capacity preserved)
    for (let i = 4; i < MAX_AD_VARIATIONS; i++) {
      await act(async () => {
        fireEvent.click(view.getByRole("button", { name: /Add Variation/i }))
      })
    }

    const dockGrid = view.getByTestId("variation-comparison-grid")
    expect(dockGrid.className).toContain("ad-dock-grid")
    expect(dockGrid.children).toHaveLength(MAX_AD_VARIATIONS)

    // Each horizontal dock card uses compact side-by-side thumbnail container and compact canvas flag
    const compactThumbs = dockGrid.querySelectorAll(
      '[data-testid="ad-canvas-aspect-frame"][data-compact="true"]'
    )
    expect(compactThumbs).toHaveLength(MAX_AD_VARIATIONS)
    const firstThumbContainer = compactThumbs[0].closest(
      '[data-testid^="variation-thumb-"]'
    ) as HTMLElement
    expect(firstThumbContainer).toBeTruthy()
    expect(firstThumbContainer.className).toContain("w-[68px]")

    // Limit reached button disables cleanly at 8/8
    expect(
      (
        view.getByRole("button", {
          name: /Limit Reached \(8\)/i
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)

    // Left Rail navigation back to Step 1 and returning to Step 4 keeps all 8 variations intact
    const leftRail = view.getByTestId("ad-studio-left-rail")
    fireEvent.click(
      within(leftRail).getByRole("button", {
        name: /Step 1: Configuration & Assets/i
      })
    )
    expect(studioContainer.getAttribute("data-has-dock")).toBe("false")
    expect(view.queryByTestId("ad-studio-variation-dock")).toBeNull()

    fireEvent.click(
      within(leftRail).getByRole("button", {
        name: /Step 4: Composition & Export/i
      })
    )
    expect(studioContainer.getAttribute("data-has-dock")).toBe("true")
    expect(view.getByTestId("variation-comparison-grid").children).toHaveLength(
      MAX_AD_VARIATIONS
    )
  })

  it("preserves mobile 390px natural scroll structure and Sheet navigation cleanly", () => {
    window.matchMedia = createMockMatchMedia(true).matchMediaFn as any
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 390
    })

    const view = renderStudioInDashboard()
    const scrollContainer = view.getByTestId("ad-studio-scroll-container")
    expect(scrollContainer.className).toContain("overflow-y-auto")

    // Mobile Sheet toggle opens cleanly without replacing Studio DOM
    fireEvent.click(view.getByRole("button", { name: "Open sidebar" }))
    expect(view.getByRole("dialog")).toBeTruthy()
    fireEvent.click(view.getByRole("button", { name: "Close sidebar" }))

    // Mobile Left Rail collapses/expands cleanly for compact vertical reachability
    const leftRail = view.getByTestId("ad-studio-left-rail")
    const railToggle = within(leftRail).getByRole("button", {
      name: /Hide steps|Show steps/i
    })
    fireEvent.click(railToggle)
    const railBody = leftRail.querySelector(".ad-left-rail-body") as HTMLElement
    expect(railBody.getAttribute("data-collapsed")).toBe("true")
  })
})
