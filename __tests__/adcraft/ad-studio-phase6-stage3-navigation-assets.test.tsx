import React from "react"
import { act, fireEvent, render, within } from "@testing-library/react"
import { AdStudio } from "@/components/adcraft/ad-studio"
import {
  AdStudioLeftRail,
  StudioWorkflowStepItem
} from "@/components/adcraft/ad-studio-left-rail"
import {
  buildFourPresetVariations
} from "@/lib/adcraft/composition-helpers"
import {
  AdStudioAsset,
  EditableAdCopy,
  GeneratedBackgroundItem,
  initialStudioConfig
} from "@/lib/adcraft/use-ad-studio"
import {
  AD_FORMATS,
  AdVariation,
  GeneratedAdCopy,
  MAX_AD_VARIATIONS
} from "@/types/adcraft"
import {
  IconFileText,
  IconLayersIntersect,
  IconPalette,
  IconPhoto
} from "@tabler/icons-react"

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

const secondDataUrl =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQzwAEjDAGACfAAwGBv9kEAAAAAElFTkSuQmCC"

const emptyAsset: AdStudioAsset = {
  file: null,
  dataUrl: null,
  name: null,
  size: null,
  width: null,
  height: null,
  hasAlpha: null,
  mimeType: null
}

const sampleProductAsset: AdStudioAsset = {
  file: null,
  dataUrl: sampleDataUrl,
  name: "product-cutout.png",
  size: 2048,
  width: 400,
  height: 300,
  hasAlpha: true,
  mimeType: "image/png"
}

const sampleLogoAsset: AdStudioAsset = {
  file: null,
  dataUrl: secondDataUrl,
  name: "brand-mark.png",
  size: 1024,
  width: 180,
  height: 60,
  hasAlpha: false,
  mimeType: "image/png"
}

const sampleBackground: GeneratedBackgroundItem = {
  id: "bg-stage3-1",
  visual: {
    base64: sampleDataUrl.split(",")[1],
    dataUrl: sampleDataUrl,
    format: "png",
    aspectRatio: "1:1",
    finishReason: "SUCCESS",
    width: 1080,
    height: 1080
  },
  promptUsed: "Minimal warm stone studio plinth",
  negativePromptUsed: "",
  formatUsed: "square",
  providerUsed: "stability",
  modelUsed: "stability-image-ultra",
  width: 1080,
  height: 1080,
  aspectRatio: "1:1",
  stabilityAspectRatio: "1:1",
  generatedAt: "2026-12-08T08:00:00Z"
}

const sampleCopy: GeneratedAdCopy = {
  headline: "Studio Lamp",
  primaryText: "Warm architectural lighting.",
  description: "Machined aluminum finish",
  callToAction: "Shop Now",
  visualDirection: "Minimal warm stone studio plinth",
  backgroundPrompt: "Minimal warm stone studio plinth",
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

const builtVariations = buildFourPresetVariations({
  config: initialStudioConfig,
  generatedCopy: sampleCopy,
  baseEditableCopy: sampleEditableCopy
})

const sampleVariations: AdVariation[] = [
  {
    ...builtVariations[0],
    id: "var-1",
    name: "Hero Spotlight"
  },
  {
    ...builtVariations[1],
    id: "var-2",
    name: "Minimal Light"
  }
]

const buildSteps = (overrides?: Partial<Record<1 | 2 | 3 | 4, Partial<StudioWorkflowStepItem>>>): StudioWorkflowStepItem[] => [
  {
    number: 1,
    title: "Configuration & Assets",
    description: "Product details, format & assets",
    icon: IconPalette,
    status: "completed",
    isNavigable: true,
    ...overrides?.[1]
  },
  {
    number: 2,
    title: "Ad Copy Generation",
    description: "Cloudflare Workers AI structured copy",
    icon: IconFileText,
    status: "current",
    badge: "Outdated",
    isNavigable: true,
    ...overrides?.[2]
  },
  {
    number: 3,
    title: "Background Generation",
    description: "Stability AI visual rendering",
    icon: IconPhoto,
    status: "pending",
    isNavigable: true,
    ...overrides?.[3]
  },
  {
    number: 4,
    title: "Composition & Export",
    description: "Edit copy, layout, styling & export",
    icon: IconLayersIntersect,
    status: "pending",
    isNavigable: false,
    ...overrides?.[4]
  }
]

function assertLightModeTokens(container: HTMLElement) {
  const all = [container, ...Array.from(container.querySelectorAll<HTMLElement>("*"))]
  for (const el of all) {
    const className =
      typeof el.className === "string"
        ? el.className
        : el.getAttribute("class") || ""
    expect(className).not.toMatch(/\bdark:/)
    expect(className).not.toMatch(/\bshadow-2xs\b/)
    expect(className).not.toMatch(/\bshadow-xs\b/)
  }
}

async function advanceStudioToStep4(studio: ReturnType<typeof render>) {
  fireEvent.change(studio.getByLabelText(/Product Name/i), {
    target: { value: "Aura Lamp" }
  })
  fireEvent.change(studio.getByLabelText(/Product Description/i), {
    target: { value: "Warm architectural lighting for studio desks." }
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

describe("Phase 6 Stage 3 — Left Rail Navigation & Assets Organization", () => {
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
              copy: {
                headline: "Stage 3 Studio Headline",
                primaryText: "Structured navigation and clean asset visibility.",
                description: "Balanced studio framing",
                callToAction: "Shop Now",
                visualDirection: "Minimal architectural plinth",
                backgroundPrompt: "Warm sandstone backdrop",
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
      if (url.includes("/api/adcraft/generate-visual")) {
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
                promptLength: 23
              }
            }
          })
        } as Response
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({})
      } as Response
    })
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it("renders semantic step navigation with non-color-only Done, Outdated, Ready, Locked, Current, and Fix needed indicators", () => {
    const onSelectStep = jest.fn()
    const view = render(
      <AdStudioLeftRail
        steps={buildSteps({
          1: { status: "completed", isNavigable: true },
          2: { status: "current", badge: "Outdated", isNavigable: true },
          3: { status: "pending", isNavigable: true },
          4: { status: "pending", isNavigable: false }
        })}
        currentStep={2}
        blockerStep={1}
        productImage={emptyAsset}
        logoImage={emptyAsset}
        generatedBackgrounds={[]}
        variations={[sampleVariations[0]]}
        activeVariationId="var-1"
        canNavigateToStep4={false}
        onSelectStep={onSelectStep}
        onSelectVariation={jest.fn()}
      />
    )

    assertLightModeTokens(view.container)

    const nav = view.getByRole("navigation", {
      name: "Advertisement Studio progress"
    })
    const stepList = within(nav).getByRole("list")
    expect(within(stepList).getAllByRole("listitem")).toHaveLength(4)

    const step1Btn = within(nav).getByRole("button", {
      name: /Step 1: Configuration & Assets/i
    })
    const step2Btn = within(nav).getByRole("button", {
      name: /Step 2: Ad Copy Generation/i
    })
    const step3Btn = within(nav).getByRole("button", {
      name: /Step 3: Background Generation/i
    })
    const step4Btn = within(nav).getByRole("button", {
      name: /Step 4: Composition & Export/i
    })

    expect(within(step1Btn).getByText("Fix needed")).toBeTruthy()
    expect(within(step2Btn).getByText("Outdated")).toBeTruthy()
    expect(step2Btn.getAttribute("aria-current")).toBe("step")
    expect(within(step3Btn).getByText("Ready")).toBeTruthy()
    expect(within(step4Btn).getByText("Locked")).toBeTruthy()
    expect((step4Btn as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(step4Btn)
    expect(onSelectStep).not.toHaveBeenCalled()

    fireEvent.click(step1Btn)
    expect(onSelectStep).toHaveBeenCalledWith(1)
  })

  it("displays organized Project Assets statuses, thumbnails, and error states without duplicating filenames or fake upload controls", () => {
    const onSelectStep = jest.fn()
    const readyView = render(
      <AdStudioLeftRail
        steps={buildSteps({
          1: { status: "completed" },
          2: { status: "completed", badge: "Generated" },
          3: { status: "current", badge: "Generated", isNavigable: true },
          4: { status: "pending", isNavigable: true }
        })}
        currentStep={3}
        productImage={sampleProductAsset}
        logoImage={sampleLogoAsset}
        generatedBackgrounds={[sampleBackground]}
        selectedBackground={sampleBackground}
        variations={sampleVariations}
        activeVariationId="var-1"
        canNavigateToStep4={true}
        onSelectStep={onSelectStep}
        onSelectVariation={jest.fn()}
      />
    )

    const assetsRegion = readyView.getByRole("region", { name: "Project assets" })
    expect(within(assetsRegion).getByText("2/2 · 1 bg")).toBeTruthy()
    expect(within(assetsRegion).getByText("400×300 · Alpha")).toBeTruthy()
    expect(within(assetsRegion).getByText("180×60 · Solid")).toBeTruthy()
    expect(within(assetsRegion).getByText("1080×1080 · 1:1")).toBeTruthy()
    expect(within(assetsRegion).getByText("1 ready")).toBeTruthy()
    expect(readyView.queryByText("product-cutout.png")).toBeNull()
    expect(readyView.queryByText("brand-mark.png")).toBeNull()

    expect(
      within(assetsRegion).getByAltText("Product asset thumbnail")
    ).toBeTruthy()
    expect(
      within(assetsRegion).getByAltText("Brand logo thumbnail")
    ).toBeTruthy()
    const bgThumb = within(assetsRegion).getByAltText(
      "Selected background thumbnail"
    )
    expect(bgThumb).toBeTruthy()

    // Thumbnail load failure degrades cleanly instead of keeping broken img
    fireEvent.error(bgThumb)
    expect(
      within(assetsRegion).queryByAltText("Selected background thumbnail")
    ).toBeNull()

    // Only real step navigation controls exist (no Upload/Replace/Remove inputs/buttons)
    expect(within(assetsRegion).queryByRole("button", { name: /Upload|Replace|Remove/i })).toBeNull()
    fireEvent.click(
      within(assetsRegion).getByRole("button", {
        name: "Inspect product asset in Step 1"
      })
    )
    expect(onSelectStep).toHaveBeenCalledWith(1)
    readyView.unmount()

    // Error + locked state presentation
    const errorView = render(
      <AdStudioLeftRail
        steps={buildSteps({
          1: { status: "current", isNavigable: true },
          2: { status: "pending", isNavigable: false },
          3: { status: "pending", isNavigable: false },
          4: { status: "pending", isNavigable: false }
        })}
        currentStep={1}
        productImage={emptyAsset}
        logoImage={emptyAsset}
        productImageError="Unsupported product format"
        logoImageError="Logo exceeds limit"
        generatedBackgrounds={[]}
        variations={[sampleVariations[0]]}
        activeVariationId="var-1"
        canNavigateToStep4={false}
        onSelectStep={jest.fn()}
        onSelectVariation={jest.fn()}
      />
    )

    const errAssets = errorView.getByRole("region", { name: "Project assets" })
    expect(within(errAssets).getAllByText("Error")).toHaveLength(2)
    expect(
      within(errAssets).getAllByText("Invalid image — replace in Step 1")
    ).toHaveLength(2)
    expect(errorView.queryByText("Unsupported product format")).toBeNull()
    expect(errorView.queryByText("Logo exceeds limit")).toBeNull()
    const bgBtn = within(errAssets).getByRole("button", {
      name: "Inspect generated backgrounds in Step 3"
    }) as HTMLButtonElement
    expect(bgBtn.disabled).toBe(true)
    expect(within(bgBtn).getByText("Locked")).toBeTruthy()
  })

  it("shows Variation Quick Summary count and active state, and switches variations without duplicating AdVariationManager", async () => {
    const onSelectStep = jest.fn()
    const onSelectVariation = jest.fn()

    const view = render(
      <AdStudioLeftRail
        steps={buildSteps({
          1: { status: "completed", isNavigable: true },
          2: { status: "current", badge: "Generated", isNavigable: true },
          3: { status: "completed", badge: "Generated", isNavigable: true },
          4: { status: "pending", isNavigable: true }
        })}
        currentStep={2}
        productImage={emptyAsset}
        logoImage={emptyAsset}
        generatedBackgrounds={[sampleBackground]}
        selectedBackground={sampleBackground}
        variations={sampleVariations}
        activeVariationId="var-1"
        canNavigateToStep4={true}
        onSelectStep={onSelectStep}
        onSelectVariation={onSelectVariation}
      />
    )

    const variationSummary = view.getByRole("region", {
      name: "Variation quick summary"
    })
    expect(
      within(variationSummary).getByText(`2 / ${MAX_AD_VARIATIONS}`)
    ).toBeTruthy()

    const firstVarBtn = within(variationSummary).getByRole("button", {
      name: /1\. Hero Spotlight/i
    })
    const secondVarBtn = within(variationSummary).getByRole("button", {
      name: /2\. Minimal Light/i
    })
    expect(firstVarBtn.getAttribute("aria-current")).toBe("true")
    expect(within(firstVarBtn).getByText("Active")).toBeTruthy()
    expect(secondVarBtn.getAttribute("aria-current")).toBeNull()
    expect(view.queryByTestId("ad-variation-manager")).toBeNull()

    fireEvent.click(secondVarBtn)
    expect(onSelectVariation).toHaveBeenCalledWith("var-2")
    expect(onSelectStep).toHaveBeenCalledWith(4)
  })

  it("preserves Left Rail workflow/asset/variation synchronization and responsive collapse inside AdStudio", async () => {
    const studio = render(<AdStudio workspaceId="ws-stage3" />)
    const leftRail = studio.getByTestId("ad-studio-left-rail")

    // Initial Step 1 state: Step 1 shows Current, Steps 2-4 Locked
    const nav = within(leftRail).getByRole("navigation", {
      name: "Advertisement Studio progress"
    })
    expect(
      within(
        within(nav).getByRole("button", { name: /Step 1: Configuration & Assets/i })
      ).getByText("Current")
    ).toBeTruthy()
    expect(
      within(
        within(nav).getByRole("button", { name: /Step 2: Ad Copy Generation/i })
      ).getByText("Locked")
    ).toBeTruthy()

    // Responsive Hide/Show toggle works cleanly
    const toggleBtn = within(leftRail).getByRole("button", {
      name: /Hide steps/i
    })
    fireEvent.click(toggleBtn)
    expect(toggleBtn.getAttribute("aria-expanded")).toBe("false")
    fireEvent.click(toggleBtn)
    expect(toggleBtn.getAttribute("aria-expanded")).toBe("true")

    // Advance to Step 4 and generate 4 preset variations in Region D
    await advanceStudioToStep4(studio)
    const assetsRegion = within(leftRail).getByRole("region", {
      name: "Project assets"
    })
    expect(within(assetsRegion).getByText("0/2 · 1 bg")).toBeTruthy()
    expect(within(assetsRegion).getByText("1080×1080 · 1:1")).toBeTruthy()

    const dock = studio.getByTestId("ad-studio-variation-dock")
    fireEvent.click(
      within(dock).getByRole("button", { name: /Generate 4 Preset Variations/i })
    )

    const varSummary = within(leftRail).getByRole("region", {
      name: "Variation quick summary"
    })
    expect(within(varSummary).getByText(`4 / ${MAX_AD_VARIATIONS}`)).toBeTruthy()

    // Jump to Step 1 -> Done indicator stays on Step 1 when on Step 4, then on Step 2 shows Done on Step 1 & preserves 4 / 8
    fireEvent.click(
      within(nav).getByRole("button", { name: /Step 2: Ad Copy Generation/i })
    )
    expect(
      within(
        within(nav).getByRole("button", { name: /Step 1: Configuration & Assets/i })
      ).getByText("Done")
    ).toBeTruthy()
    expect(within(varSummary).getByText(`4 / ${MAX_AD_VARIATIONS}`)).toBeTruthy()

    // Clicking a variation in Left Rail returns to Step 4 and updates active variation
    const thirdVarBtn = within(varSummary).getAllByRole("button")[2]
    fireEvent.click(thirdVarBtn)
    expect(
      studio.getByRole("heading", { level: 2, name: /Step 4:/i })
    ).toBeTruthy()
    expect(thirdVarBtn.getAttribute("aria-current")).toBe("true")
    assertLightModeTokens(leftRail)
  })
})
