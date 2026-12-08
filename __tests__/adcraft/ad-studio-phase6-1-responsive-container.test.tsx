import fs from "fs"
import path from "path"
import React from "react"
import { act, fireEvent, render, within } from "@testing-library/react"
import { Dashboard, SIDEBAR_WIDTH } from "@/components/ui/dashboard"
import { AdStudio } from "@/components/adcraft/ad-studio"
import { ChatbotUIContext } from "@/context/context"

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
  }),
  usePathname: () => "/ws-phase6-1/studio",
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

function renderStudioWithDashboard(workspaceName = "Main Workspace") {
  const contextValue = {
    selectedWorkspace: { id: "ws-phase6-1", name: workspaceName },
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
        <AdStudio workspaceId="ws-phase6-1" />
      </Dashboard>
    </ChatbotUIContext.Provider>
  )
}

function parseContainerRuleBlock(
  css: string,
  containerName: string,
  minWidthPx: number
): string {
  const header = `@container ${containerName} (min-width: ${minWidthPx}px)`
  const start = css.indexOf(header)
  if (start === -1) return ""
  const braceOpen = css.indexOf("{", start)
  let depth = 0
  for (let i = braceOpen; i < css.length; i++) {
    if (css[i] === "{") depth++
    if (css[i] === "}") {
      depth--
      if (depth === 0) {
        return css.slice(braceOpen + 1, i)
      }
    }
  }
  return ""
}

describe("Phase 6.1 — Container-Aware Responsive Layout & Overflow Prevention", () => {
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
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 1280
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
                headline: "Container Query Headline",
                primaryText: "Clean responsive workspace layout.",
                description: "Balanced studio card proportions",
                callToAction: "Shop Now",
                visualDirection: "Minimal pedestal",
                backgroundPrompt: "Warm daylight studio background",
                suggestedLayout: {
                  textPlacement: "bottom",
                  productPlacement: "center"
                }
              },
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
              base64:
                "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
              dataUrl:
                "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
              format: "png",
              aspectRatio: "1:1",
              finishReason: "SUCCESS",
              width: 1080,
              height: 1080
            },
            format: {
              name: "square",
              label: "Square (1:1)",
              width: 1080,
              height: 1080,
              aspectRatio: "1:1"
            },
            metadata: {
              provider: "stability",
              model: "stability-image-ultra",
              generatedAt: "2026-12-08T08:00:00Z",
              promptLength: 31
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

  it("integrates expanded and collapsed Dashboard sidebar states cleanly around the container-aware AdStudio workspace", () => {
    const view = renderStudioWithDashboard()

    const desktopSidebar = document.getElementById(
      "workspace-desktop-sidebar"
    ) as HTMLElement
    const contentPane = view.getByTestId("dashboard-content-pane")
    const studioScroll = view.getByTestId("ad-studio-scroll-container")
    const studioContainer = studioScroll.firstElementChild as HTMLElement

    // Collapsed initially: sidebar is 0px, content pane uses flex-1 min-w-0
    expect(desktopSidebar.style.width).toBe("0px")
    expect(contentPane.className).toContain("flex-1")
    expect(contentPane.className).toContain("min-w-0")
    expect(studioContainer.className).toContain("ad-studio-container")

    // Expand Dashboard desktop sidebar -> 350px push sidebar
    fireEvent.click(view.getByRole("button", { name: "Expand sidebar" }))
    expect(desktopSidebar.style.width).toBe(`${SIDEBAR_WIDTH}px`)
    expect(contentPane.contains(studioContainer)).toBe(true)

    // Container hierarchy & DOM order preserved across regions
    const leftRail = view.getByTestId("ad-studio-left-rail")
    const canvasMain = view.getByRole("main", {
      name: "Creative artboard preview"
    })
    const propertiesSection = view.getByTestId("ad-studio-properties-panel")

    expect(leftRail.className).toContain("ad-rail-container")
    expect(leftRail.className).toContain("ad-left-rail-shell")
    expect(leftRail.parentElement?.className).toContain("ad-workspace-layout")
    expect(canvasMain.parentElement?.className).toContain("ad-editor-split")
    expect(propertiesSection.className).toContain("ad-properties-container")

    expect(
      leftRail.compareDocumentPosition(canvasMain) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(
      canvasMain.compareDocumentPosition(propertiesSection) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it("defines CSS @container rules aligned with exact available Studio widths across 1440px, 1280px, 1024px, 768px, and 390px (expanded and collapsed)", () => {
    const globalsCss = fs.readFileSync(
      path.join(process.cwd(), "app/[locale]/globals.css"),
      "utf8"
    )

    // Verify container-type declarations exist natively without plugin syntax
    expect(globalsCss).toContain("container-name: ad-studio;")
    expect(globalsCss).toContain("container-name: ad-rail;")
    expect(globalsCss).toContain("container-name: ad-properties;")
    expect(globalsCss).toContain("container-name: ad-dock;")

    const studio720 = parseContainerRuleBlock(globalsCss, "ad-studio", 720)
    const studio960 = parseContainerRuleBlock(globalsCss, "ad-studio", 960)
    const rail480 = parseContainerRuleBlock(globalsCss, "ad-rail", 480)
    const rail520 = parseContainerRuleBlock(globalsCss, "ad-rail", 520)
    const rail800 = parseContainerRuleBlock(globalsCss, "ad-rail", 800)
    const prop420 = parseContainerRuleBlock(globalsCss, "ad-properties", 420)
    const prop520 = parseContainerRuleBlock(globalsCss, "ad-properties", 520)
    const dock560 = parseContainerRuleBlock(globalsCss, "ad-dock", 560)
    const dock1120 = parseContainerRuleBlock(globalsCss, "ad-dock", 1120)

    expect(studio720).toContain("repeat(2, minmax(0, 1fr))")
    expect(studio960).toContain("flex-direction: row")
    expect(rail480).toContain("repeat(3, minmax(0, 1fr))")
    expect(rail520).toContain("repeat(2, minmax(0, 1fr))")
    expect(rail800).toContain("repeat(4, minmax(0, 1fr))")
    expect(prop420).toContain("repeat(2, minmax(0, 1fr))")
    expect(prop520).toContain("repeat(3, minmax(0, 1fr))")
    expect(dock560).toContain("flex-direction: row")
    expect(dock560).toContain("overflow-x: auto")
    expect(dock1120).toContain("flex: 0 0 292px")

    // Exact available workspace width math for 350px sidebar + 40px rail (390px expanded) vs 40px collapsed with p-2.5 sm:p-4 lg:p-4:
    const calcAvailableWidth = (viewport: number, expanded: boolean) => {
      const padding = viewport >= 640 ? 32 : 20
      const chrome = viewport < 768 ? 0 : expanded ? SIDEBAR_WIDTH + 40 : 40
      return viewport - chrome - padding
    }

    // 1440px expanded (1018px): >= 960px -> 3-pane row stays active
    expect(calcAvailableWidth(1440, true)).toBe(1018)
    expect(calcAvailableWidth(1440, true)).toBeGreaterThanOrEqual(960)

    // 1280px expanded (858px): < 960px -> Left Rail stacks cleanly above >= 720px 2-column Canvas+Properties (419px each)
    expect(calcAvailableWidth(1280, true)).toBe(858)
    expect(calcAvailableWidth(1280, true)).toBeLessThan(960)
    expect(calcAvailableWidth(1280, true)).toBeGreaterThanOrEqual(720)
    // And collapsed 1280px (1208px) stays in full 3-pane horizontal mode & wide Dock (>= 1120px)
    expect(calcAvailableWidth(1280, false)).toBe(1208)
    expect(calcAvailableWidth(1280, false)).toBeGreaterThanOrEqual(1120)

    // 1024px expanded (602px): < 720px -> Canvas stacks vertically over Properties; Dock uses compact horizontal strip (>= 560px)
    expect(calcAvailableWidth(1024, true)).toBe(602)
    expect(calcAvailableWidth(1024, true)).toBeLessThan(720)
    expect(calcAvailableWidth(1024, true)).toBeGreaterThanOrEqual(560)

    // 768px expanded (346px): < 480px rail & < 560px dock & < 420px properties -> 1-col everywhere
    expect(calcAvailableWidth(768, true)).toBe(346)
    expect(calcAvailableWidth(768, true)).toBeLessThan(480)
    expect(calcAvailableWidth(768, true)).toBeLessThan(560)
    expect(calcAvailableWidth(768, true)).toBeLessThan(420)

    // 390px mobile (370px): 1-col everywhere
    expect(calcAvailableWidth(390, false)).toBe(370)
    expect(calcAvailableWidth(390, false)).toBeLessThan(420)
  })

  it("wires container-query classes for Step 1 Platform/Tone, Left Rail grids, and prevents long-content horizontal overflow", async () => {
    const extremeName = "UltraLongUnbrokenWorkspaceNameWithoutSpaces".repeat(2)
    const view = renderStudioWithDashboard(extremeName)

    const platformSelect = view.getByLabelText(/Target Platform/i)
    const toneSelect = view.getByLabelText(/Brand Tone/i)
    expect(platformSelect.className).toContain("min-w-0")
    expect(platformSelect.className).toContain("max-w-full")
    expect(toneSelect.className).toContain("min-w-0")
    expect(toneSelect.className).toContain("max-w-full")

    const platformToneGrid = platformSelect.parentElement?.parentElement as HTMLElement
    expect(platformToneGrid.className).toContain("ad-prop-grid-2")

    const leftRail = view.getByTestId("ad-studio-left-rail")
    const stepList = within(leftRail).getByRole("list")
    expect(stepList.className).toContain("ad-rail-steps-grid")
    const assetsGrid = within(leftRail)
      .getByRole("region", { name: "Project assets" })
      .querySelector(".ad-rail-assets-grid")
    expect(assetsGrid).toBeTruthy()
    Array.from(assetsGrid!.querySelectorAll("button")).forEach(btn => {
      expect(btn.className).toContain("min-w-0")
    })

    // Trigger Step 1 validation alert & verify alert text wraps cleanly without overflow
    fireEvent.click(
      view.getByRole("button", { name: /Continue to Copy Generation/i })
    )
    const alert = view.getAllByRole("alert")[0]
    expect(alert.textContent).toContain("Product name is required")
    expect(alert.innerHTML).toContain("break-words")
    expect(alert.innerHTML).toContain("min-w-0")

    // Long workspace name is truncated cleanly in header
    const workspaceLabel = view.getByText(extremeName)
    expect(workspaceLabel.className).toContain("truncate")

    // Outer scroll container retains intentional vertical scroll + x-boundary guard
    const scrollContainer = view.getByTestId("ad-studio-scroll-container")
    expect(scrollContainer.className).toContain("overflow-y-auto")
    expect(scrollContainer.className).toContain("overflow-x-hidden")
  })

  it("keeps Step 1->Step 4 Dock container-aware and guards long variation names across mobile Sheet toggle", async () => {
    window.matchMedia = createMockMatchMedia(true).matchMediaFn as any
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 390
    })

    const view = renderStudioWithDashboard()

    // Mobile sheet toggle works cleanly at 390px without pushing main workspace
    const mobileToggle = view.getByRole("button", { name: "Open sidebar" })
    fireEvent.click(mobileToggle)
    expect(view.getByRole("dialog")).toBeTruthy()
    fireEvent.click(view.getByRole("button", { name: "Close sidebar" }))

    // Enter Step 1 details, generate copy, advance to Step 3 and check container grids
    fireEvent.change(view.getByLabelText(/Product Name/i), {
      target: { value: "Aura Studio Lamp" }
    })
    fireEvent.change(view.getByLabelText(/Product Description/i), {
      target: { value: "Clean daylight aluminum studio luminaire." }
    })
    fireEvent.click(
      view.getByRole("button", { name: /Continue to Copy Generation/i })
    )
    await act(async () => {
      fireEvent.click(
        view.getByRole("button", {
          name: /Generate Ad Copy with Cloudflare AI/i
        })
      )
    })

    const copyModelSelect = view.getByLabelText(/Cloudflare Copy Model/i)
    expect(copyModelSelect.className).toContain("min-w-0")
    expect(copyModelSelect.className).toContain("max-w-full")

    // Advance to Step 3 and Step 4 to verify Variation Dock wrapping & select/truncation guards
    fireEvent.click(
      view.getByRole("button", { name: /Continue to Background Generation/i })
    )
    await act(async () => {
      fireEvent.click(
        view.getByRole("button", {
          name: /Generate Background with Stability AI/i
        })
      )
    })
    fireEvent.click(
      view.getByRole("button", { name: /Continue to Composition & Export/i })
    )

    // Verify Step 4 composition <select> controls constrain width cleanly
    const textAlignSelect = view.getByLabelText(/Text Align/i)
    const exportFormatSelect = view.getByLabelText(/Export Image Format/i)
    expect(textAlignSelect.className).toContain("min-w-0")
    expect(textAlignSelect.className).toContain("max-w-full")
    expect(exportFormatSelect.className).toContain("min-w-0")
    expect(exportFormatSelect.className).toContain("max-w-full")

    // Generate 4 presets + add extra variations up to 6 total and rename one with a long unbroken name
    await act(async () => {
      fireEvent.click(
        view.getByRole("button", { name: /Generate 4 Preset Variations/i })
      )
    })
    await act(async () => {
      fireEvent.click(view.getByRole("button", { name: /Add Variation/i }))
    })
    await act(async () => {
      fireEvent.click(view.getByRole("button", { name: /Add Variation/i }))
    })

    const renameBtn = view.getAllByRole("button", {
      name: /^Rename /i
    })[0]
    fireEvent.click(renameBtn)
    const longVariationName =
      "UltraLongUnbrokenVariationTitleWithoutSpaces_0123456789"
    const renameInput = view.getByLabelText(/^Rename /i, {
      selector: "input"
    })
    fireEvent.change(renameInput, { target: { value: longVariationName } })
    fireEvent.click(view.getByRole("button", { name: /^Save$/i }))

    const dockSection = view.getByTestId("ad-studio-variation-dock")
    expect(dockSection.className).toContain("ad-dock-container")
    const dockGrid = dockSection.querySelector(".ad-dock-grid") as HTMLElement
    expect(dockGrid).toBeTruthy()
    expect(dockGrid.children.length).toBe(6)
    Array.from(dockGrid.children).forEach(card => {
      expect((card as HTMLElement).className).toContain("min-w-0")
    })

    // Select the renamed card so activeVariation displays the long unbroken name in Canvas & Left Rail
    fireEvent.click(
      within(dockGrid).getByText(longVariationName).closest("button")!
    )

    const leftRailVariations = view
      .getByTestId("ad-studio-left-rail")
      .querySelector(".ad-rail-variations-list") as HTMLElement
    expect(leftRailVariations).toBeTruthy()
    Array.from(leftRailVariations.querySelectorAll("button")).forEach(btn => {
      expect(btn.className).toContain("min-w-0")
      expect(btn.className).toContain("max-w-full")
    })

    const canvasPanel = view.getByRole("main", {
      name: "Creative artboard preview"
    })
    const canvasLabels = within(canvasPanel).getAllByText(longVariationName)
    expect(canvasLabels.length).toBeGreaterThanOrEqual(2)
    expect(canvasLabels[0].className).toContain("truncate")
    expect(canvasLabels[1].className).toContain("truncate")
    expect(canvasLabels[1].className).toContain("min-w-0")
  })
})
