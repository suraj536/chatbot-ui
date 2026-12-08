import React from "react"
import { act, fireEvent, render, within } from "@testing-library/react"
import { AdStudio } from "@/components/adcraft/ad-studio"
import { AdCanvasPreview } from "@/components/adcraft/ad-canvas-preview"

const mockRouterPush = jest.fn()

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockRouterPush,
    replace: jest.fn()
  })
}))

function buildValidPngDataUrl(width = 128, height = 128): string {
  const bytes = new Uint8Array(29)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  bytes.set([0x00, 0x00, 0x00, 0x0d], 8)
  bytes.set([0x49, 0x48, 0x44, 0x52], 12)
  bytes[16] = (width >>> 24) & 0xff
  bytes[17] = (width >>> 16) & 0xff
  bytes[18] = (width >>> 8) & 0xff
  bytes[19] = width & 0xff
  bytes[20] = (height >>> 24) & 0xff
  bytes[21] = (height >>> 16) & 0xff
  bytes[22] = (height >>> 8) & 0xff
  bytes[23] = height & 0xff
  bytes[24] = 8
  bytes[25] = 6
  return `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`
}

function mockStudioFetch() {
  const visualDataUrl = buildValidPngDataUrl(512, 512)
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
              headline: "Stage 2B Studio Artboard Headline",
              primaryText:
                "Balanced daylight framing for product photography and readable typography.",
              description: "Crafted light-mode creative composition",
              callToAction: "Shop Collection",
              visualDirection:
                "Minimalist stone pedestal bathed in diffused daylight.",
              backgroundPrompt:
                "Clean neutral alabaster tabletop under soft morning studio key light",
              suggestedLayout: {
                textPlacement: "bottom",
                productPlacement: "center",
                colorPaletteSuggestion: ["#202633", "#C49A52"]
              },
              headlineAlternatives: ["Stage 2B Studio Artboard Headline"],
              copyAlternatives: [
                "Balanced daylight framing for product photography and readable typography."
              ]
            },
            metadata: {
              provider: "cloudflare",
              model: "@cf/meta/llama-3.1-8b-instruct-fp8",
              generatedAt: "2026-12-04T12:00:00Z"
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
            base64: visualDataUrl.split(",")[1],
            dataUrl: visualDataUrl,
            format: "png",
            aspectRatio: "1:1",
            finishReason: "SUCCESS",
            width: 512,
            height: 512
          },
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
            generatedAt: "2026-12-04T12:00:00Z",
            promptLength: 69
          }
        }
      })
    } as any
  }) as any
}

async function advanceStudioToStep4(
  studio: ReturnType<typeof render>,
  options?: { productName?: string }
) {
  fireEvent.change(studio.getByLabelText(/Product Name/i), {
    target: {
      value: options?.productName ?? "Solstice Desk Lamp"
    }
  })
  fireEvent.change(studio.getByLabelText(/Product Description/i), {
    target: {
      value: "Architectural warm daylight desk lamp machined in brushed aluminum."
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
      studio.getByRole("button", { name: /Generate Background with Stability AI/i })
    )
  })

  fireEvent.click(
    studio.getByRole("button", { name: /Continue to Composition & Export/i })
  )
}

function assertNoDarkUtilities(container: HTMLElement) {
  const nodes = container.querySelectorAll("[class]")
  nodes.forEach(node => {
    const cls = node.getAttribute("class") || ""
    expect(cls).not.toMatch(/(?:^|\s)dark:/)
  })
}

describe("Phase 5.6 Stage 2B — Creative Artboard & Responsive Workspace", () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
    mockStudioFetch()
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it("bounds the Studio workspace inside max-w-[1440px], aligns natural DOM and visual order across Left Rail, Central Canvas, and Right Properties, and renders light-mode tokens only", () => {
    const studio = render(<AdStudio workspaceId="ws-stage2b" />)
    const scrollContainer = studio.getByTestId("ad-studio-scroll-container")

    expect(scrollContainer.className).toContain("bg-background")

    const boundedWrapper = scrollContainer.firstElementChild as HTMLElement
    expect(boundedWrapper).toBeTruthy()
    expect(boundedWrapper.className).toContain("max-w-[1440px]")
    expect(boundedWrapper.className).toContain("mx-auto")

    const leftRail = studio.getByTestId("ad-studio-left-rail")
    const artboardMain = studio.getByRole("main", {
      name: "Creative artboard preview"
    })
    const activeHeading = studio.getByRole("heading", {
      level: 2,
      name: /Step 1:/i
    })
    const editorSection = activeHeading.closest("section") as HTMLElement

    expect(leftRail).toBeTruthy()
    expect(artboardMain).toBeTruthy()
    expect(editorSection).toBeTruthy()

    // Phase 6: Natural DOM & keyboard order matches visual Left Rail -> Central Canvas -> Right Properties
    expect(leftRail.className).not.toMatch(/(?:^|\s)(?:lg:)?order-/)
    expect(artboardMain.className).not.toMatch(/(?:^|\s)(?:lg:)?order-/)
    expect(editorSection.className).not.toMatch(/(?:^|\s)(?:lg:)?order-/)
    expect(
      leftRail.compareDocumentPosition(artboardMain) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(
      artboardMain.compareDocumentPosition(editorSection) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()

    assertNoDarkUtilities(studio.container)
  })

  it("toggles mobile/tablet artboard collapse cleanly while preserving container-aware desktop visibility", () => {
    const studio = render(<AdStudio workspaceId="ws-stage2b" />)
    const artboardAside = studio.getByRole("main", {
      name: "Creative artboard preview"
    })

    const toggleButton = within(artboardAside).getByRole("button", {
      name: /Hide preview/i
    })
    const controlsId = toggleButton.getAttribute("aria-controls")
    expect(controlsId).toBeTruthy()
    expect(toggleButton.getAttribute("aria-expanded")).toBe("true")
    expect(toggleButton.className).toContain("ad-canvas-toggle")

    const contentRegion = document.getElementById(controlsId!) as HTMLElement
    expect(contentRegion).toBeTruthy()
    expect(contentRegion.className).toContain("ad-canvas-body")
    expect(contentRegion.getAttribute("data-collapsed")).toBe("false")

    fireEvent.click(toggleButton)
    expect(toggleButton.getAttribute("aria-expanded")).toBe("false")
    expect(toggleButton.textContent).toMatch(/Show preview/i)
    expect(contentRegion.getAttribute("data-collapsed")).toBe("true")

    fireEvent.click(toggleButton)
    expect(toggleButton.getAttribute("aria-expanded")).toBe("true")
    expect(toggleButton.textContent).toMatch(/Hide preview/i)
    expect(contentRegion.getAttribute("data-collapsed")).toBe("false")
  })

  it("distinguishes Steps 1-3 Layout Blueprint from Step 4 Live Canvas, preserves aspect ratios, and keeps one shared canvas DOM instance", async () => {
    const studio = render(<AdStudio workspaceId="ws-stage2b" />)
    const artboardAside = studio.getByRole("main", {
      name: "Creative artboard preview"
    })

    // Step 1 uses Layout Blueprint, not Live Canvas
    expect(
      within(artboardAside).getByText("Creative Preview Frame")
    ).toBeTruthy()
    expect(within(artboardAside).getByText("Layout Blueprint")).toBeTruthy()
    expect(
      within(artboardAside).getByText(
        /Draft layout blueprint — final pixel composition renders in Step 4 Live Canvas\./i
      )
    ).toBeTruthy()
    expect(studio.queryAllByTestId("ad-canvas-preview")).toHaveLength(0)

    const blueprintMatte = studio.getByTestId("studio-blueprint-matte")
    expect(blueprintMatte.className).toContain("bg-secondary/80")

    const blueprintFrame = studio.getByTestId("studio-blueprint-frame")
    expect(blueprintFrame.className).toContain("aspect-square")

    // Switch formats and verify real aspect-ratio blueprint framing
    fireEvent.click(studio.getByRole("button", { name: /1080×1920/i }))
    expect(blueprintFrame.className).toContain("aspect-[9/16]")
    expect(blueprintFrame.className).toContain("max-w-[250px]")

    fireEvent.click(studio.getByRole("button", { name: /1080×1350/i }))
    expect(blueprintFrame.className).toContain("aspect-[4/5]")
    expect(blueprintFrame.className).toContain("max-w-[320px]")

    fireEvent.click(studio.getByRole("button", { name: /1200×628/i }))
    expect(blueprintFrame.className).toContain("aspect-[1.91/1]")
    expect(blueprintFrame.className).toContain("max-w-[420px]")

    // Restore Square before advancing to Step 4
    fireEvent.click(studio.getByRole("button", { name: /1080×1080/i }))
    expect(blueprintFrame.className).toContain("aspect-square")

    await advanceStudioToStep4(studio)

    // Step 4 switches the shared artboard container to Live Canvas with a single canvas DOM instance
    expect(
      within(artboardAside).getByText("Live Canvas Composition")
    ).toBeTruthy()
    expect(within(artboardAside).getByText("Live Canvas")).toBeTruthy()
    expect(studio.queryByTestId("studio-blueprint-frame")).toBeNull()

    const canvasInstances = studio.getAllByTestId("ad-canvas-preview")
    expect(canvasInstances).toHaveLength(1)
    expect(artboardAside.contains(canvasInstances[0])).toBe(true)

    const aspectFrame = within(artboardAside).getByTestId(
      "ad-canvas-aspect-frame"
    )
    expect(aspectFrame.className).toContain("bg-card")
    expect(aspectFrame.className).toContain("shadow-surface")
    expect(aspectFrame.className).toContain("aspect-square")
    assertNoDarkUtilities(studio.container)
  })

  it("reflects textPlacement and prevents long copy/CTA overflow inside the Steps 1-3 Layout Blueprint", async () => {
    const studio = render(<AdStudio workspaceId="ws-stage2b" />)
    await advanceStudioToStep4(studio)

    // Set extreme-length headline and Top Stack placement on Step 4
    fireEvent.change(studio.getByLabelText(/Headline/i), {
      target: {
        value:
          "UltraLongUnbrokenArchitecturalLuminaireHeadlineThatShouldNeverClipOrBreakTheArtboardFrame"
      }
    })
    fireEvent.change(studio.getByLabelText(/Call to Action \(CTA\)/i), {
      target: {
        value: "Explore Limited Seasonal Editions Online Now"
      }
    })
    fireEvent.click(studio.getByRole("radio", { name: "Top Stack" }))

    // Jump back to Step 2 and inspect the blueprint placement & overflow styling
    fireEvent.click(
      studio.getByRole("button", { name: /Step 2: Ad Copy Generation/i })
    )

    const contentArea = studio.getByTestId("studio-blueprint-content")
    expect(contentArea.className).toContain("flex-col-reverse")

    const headlineEl = within(contentArea).getByText(
      /UltraLongUnbrokenArchitecturalLuminaire/i
    )
    expect(headlineEl.className).toContain("break-words")
    expect(headlineEl.className).toContain("line-clamp-2")

    const ctaEl = within(contentArea).getByText(
      "Explore Limited Seasonal Editions Online Now"
    )
    expect(ctaEl.className).toContain("truncate")
  })

  it("aligns landscape Left Column and Right Column copy placement accurately in Layout Blueprint", async () => {
    const studio = render(<AdStudio workspaceId="ws-stage2b" />)
    fireEvent.click(studio.getByRole("button", { name: /1200×628/i }))

    await advanceStudioToStep4(studio)

    fireEvent.click(studio.getByRole("radio", { name: "Left Column" }))
    fireEvent.click(
      studio.getByRole("button", { name: /Step 2: Ad Copy Generation/i })
    )
    expect(
      studio.getByTestId("studio-blueprint-content").className
    ).toContain("flex-row-reverse")

    fireEvent.click(
      studio.getByRole("button", { name: /Step 4: Composition & Export/i })
    )
    fireEvent.click(studio.getByRole("radio", { name: "Right Column" }))
    fireEvent.click(
      studio.getByRole("button", { name: /Step 2: Ad Copy Generation/i })
    )
    expect(
      studio.getByTestId("studio-blueprint-content").className
    ).toContain("flex-row")
    expect(
      studio.getByTestId("studio-blueprint-content").className
    ).not.toContain("flex-row-reverse")
  })

  it("renders AdCanvasPreview in light-mode artboard surfaces without dark classes", () => {
    const preview = render(
      <AdCanvasPreview
        compositionInput={null}
        compositionInputError="Waiting for required fields"
      />
    )
    assertNoDarkUtilities(preview.container)
    expect(preview.getByText("Composition Preview Notice")).toBeTruthy()
  })
})
