import React from "react"
import { act, fireEvent, render, within } from "@testing-library/react"
import { AdStudio } from "@/components/adcraft/ad-studio"
import { AdStudioComposeStep } from "@/components/adcraft/ad-studio-compose-step"
import {
  buildFourPresetVariations,
  resolveInitialCompositionStyling
} from "@/lib/adcraft/composition-helpers"
import {
  EditableAdCopy,
  initialAsset,
  initialStudioConfig
} from "@/lib/adcraft/use-ad-studio"
import { GeneratedAdCopy, MAX_AD_VARIATIONS } from "@/types/adcraft"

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
              headline: "Phase 6 Studio Workspace Headline",
              primaryText:
                "Cohesive 4-region editor workspace preserving existing state.",
              description: "Stage 1 architecture check",
              callToAction: "Shop Now",
              visualDirection:
                "Warm sunlit studio composition on pale stone desk.",
              backgroundPrompt:
                "Clean pale travertine desktop surface under soft morning studio key light",
              suggestedLayout: {
                textPlacement: "bottom",
                productPlacement: "center",
                colorPaletteSuggestion: ["#C49A52", "#4779B8"]
              },
              headlineAlternatives: ["Phase 6 Studio Workspace Headline"],
              copyAlternatives: [
                "Cohesive 4-region editor workspace preserving existing state."
              ]
            },
            metadata: {
              provider: "cloudflare",
              model: "@cf/meta/llama-3.1-8b-instruct-fp8",
              generatedAt: "2026-12-07T06:00:00Z"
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
            generatedAt: "2026-12-07T06:00:00Z",
            promptLength: 74
          }
        }
      })
    } as any
  }) as any
}

async function advanceStudioToStep4(studio: ReturnType<typeof render>) {
  fireEvent.change(studio.getByLabelText(/Product Name/i), {
    target: { value: "Solstice Desk Lamp" }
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
      studio.getByRole("button", {
        name: /Generate Background with Stability AI/i
      })
    )
  })
  fireEvent.click(
    studio.getByRole("button", { name: /Continue to Composition & Export/i })
  )
}

describe("Phase 6 Stage 1 — Workspace Shell & 4-Region Creative Editor Architecture", () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
    mockStudioFetch()
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it("renders a single workflow navigation inside the Left Rail while keeping Top Toolbar focused on workspace actions", () => {
    const studio = render(<AdStudio workspaceId="ws-phase6" />)

    // Exactly one workflow progress nav inside Left Rail
    const progressNavs = studio.getAllByRole("navigation", {
      name: "Advertisement Studio progress"
    })
    expect(progressNavs).toHaveLength(1)

    const leftRail = studio.getByTestId("ad-studio-left-rail")
    expect(leftRail.contains(progressNavs[0])).toBe(true)

    // Top toolbar has workspace actions only (no step navigation buttons)
    const header = studio.getByRole("banner", { name: "Studio workspace header" })
    expect(
      within(header).queryByRole("button", {
        name: /Step 1: Configuration & Assets/i
      })
    ).toBeNull()
    expect(
      within(header).getByRole("button", { name: /Back to Chat/i })
    ).toBeTruthy()
    expect(
      within(header).getByRole("button", { name: /Reset Studio/i })
    ).toBeTruthy()

    // Strictly one <main> landmark without nesting
    const mains = studio.getAllByRole("main")
    expect(mains).toHaveLength(1)
    expect(mains[0].getAttribute("aria-label")).toBe("Creative artboard preview")
  })

  it("toggles responsive Left Rail collapse for narrow containers and maintains natural DOM order across regions", () => {
    const studio = render(<AdStudio workspaceId="ws-phase6" />)
    const leftRail = studio.getByTestId("ad-studio-left-rail")
    const centralCanvas = studio.getByRole("main", {
      name: "Creative artboard preview"
    })
    const propertiesHeading = studio.getByRole("heading", {
      level: 2,
      name: /Step 1:/i
    })
    const rightProperties = propertiesHeading.closest("section") as HTMLElement

    expect(
      leftRail.compareDocumentPosition(centralCanvas) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(
      centralCanvas.compareDocumentPosition(rightProperties) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()

    const toggleBtn = within(leftRail).getByRole("button", {
      name: /Hide steps/i
    })
    const controlsId = toggleBtn.getAttribute("aria-controls")
    expect(controlsId).toBeTruthy()
    expect(toggleBtn.getAttribute("aria-expanded")).toBe("true")
    expect(toggleBtn.className).toContain("ad-left-rail-toggle")

    const railBody = document.getElementById(controlsId!) as HTMLElement
    expect(railBody.className).toContain("ad-left-rail-body")
    expect(railBody.getAttribute("data-collapsed")).toBe("false")

    fireEvent.click(toggleBtn)
    expect(toggleBtn.getAttribute("aria-expanded")).toBe("false")
    expect(railBody.getAttribute("data-collapsed")).toBe("true")
  })

  it("keeps Variation Dock hidden during Steps 1-3 and mounts exactly one AdVariationManager in Region D on Step 4 while preserving variation state across step changes", async () => {
    const studio = render(<AdStudio workspaceId="ws-phase6" />)

    // Step 1: Variation Dock absent so canvas/properties get maximum space
    expect(studio.queryByTestId("ad-studio-variation-dock")).toBeNull()
    expect(studio.queryByTestId("ad-variation-manager")).toBeNull()

    await advanceStudioToStep4(studio)

    // Step 4: Bottom Variation Dock mounts exactly one AdVariationManager + preserves single AdCanvasPreview
    const dock = studio.getByTestId("ad-studio-variation-dock")
    const rightProperties = studio
      .getByRole("heading", { level: 2, name: /Step 4:/i })
      .closest("section") as HTMLElement

    expect(
      rightProperties.compareDocumentPosition(dock) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(studio.getAllByTestId("ad-variation-manager")).toHaveLength(1)
    expect(dock.contains(studio.getByTestId("ad-variation-manager"))).toBe(true)
    expect(studio.getAllByTestId("ad-canvas-preview")).toHaveLength(1)
    expect(
      within(dock).getByText(new RegExp(`1 \\/ ${MAX_AD_VARIATIONS}`))
    ).toBeTruthy()

    // Generate 4 preset variations inside Region D, jump back to Step 2, and return to Step 4
    fireEvent.click(
      within(dock).getByRole("button", { name: /Generate 4 Preset Variations/i })
    )
    expect(
      within(dock).getByText(new RegExp(`4 \\/ ${MAX_AD_VARIATIONS}`))
    ).toBeTruthy()

    fireEvent.click(
      studio.getByRole("button", { name: /Step 2: Ad Copy Generation/i })
    )
    expect(studio.queryByTestId("ad-studio-variation-dock")).toBeNull()

    fireEvent.click(
      studio.getByRole("button", { name: /Step 4: Composition & Export/i })
    )
    const restoredDock = studio.getByTestId("ad-studio-variation-dock")
    expect(
      within(restoredDock).getByText(new RegExp(`4 \\/ ${MAX_AD_VARIATIONS}`))
    ).toBeTruthy()
  })

  it("preserves standalone AdStudioComposeStep showInlineVariations=true default when rendered outside AdStudio", () => {
    const sampleCopy: GeneratedAdCopy = {
      headline: "Standalone Headline",
      primaryText: "Standalone supporting body text.",
      description: "Supporting feature summary.",
      callToAction: "Shop Now",
      visualDirection: "Clean studio background.",
      backgroundPrompt: "Warm daylight surface",
      suggestedLayout: {
        textPlacement: "bottom",
        productPlacement: "center"
      }
    }
    const editableCopy: EditableAdCopy = {
      headline: sampleCopy.headline,
      primaryText: sampleCopy.primaryText,
      description: sampleCopy.description,
      callToAction: sampleCopy.callToAction,
      backgroundPrompt: sampleCopy.backgroundPrompt
    }

    const standaloneConfig = {
      ...initialStudioConfig,
      productName: "Lamp"
    }
    const standaloneVariations = buildFourPresetVariations({
      config: standaloneConfig,
      generatedCopy: sampleCopy,
      baseEditableCopy: editableCopy
    }).slice(0, 1)

    const standalone = render(
      <AdStudioComposeStep
        config={standaloneConfig}
        generatedCopy={sampleCopy}
        editableCopy={editableCopy}
        editableBadgeText="20% OFF"
        productImage={initialAsset}
        logoImage={initialAsset}
        compositionStyling={resolveInitialCompositionStyling(sampleCopy)}
        compositionInput={null}
        compositionInputError={null}
        exportFormat="png"
        exportQuality={0.92}
        isExporting={false}
        exportError={null}
        lastExportResult={null}
        variations={standaloneVariations}
        activeVariationId={standaloneVariations[0].id}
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

    expect(standalone.getByTestId("ad-variation-manager")).toBeTruthy()
  })
})
