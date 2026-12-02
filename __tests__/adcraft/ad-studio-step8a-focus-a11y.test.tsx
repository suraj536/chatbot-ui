import React from "react"
import { act, fireEvent, render } from "@testing-library/react"
import { AdStudio } from "@/components/adcraft/ad-studio"
import { GeneratedAdCopy } from "@/types/adcraft"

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
    push: jest.fn()
  })
}))

describe("Phase 5.5 Step 8A — AdStudio Successful Navigation Focus Management", () => {
  const sampleDataUrl =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

  const mockCopy: GeneratedAdCopy = {
    headline: "Studio Clarity Perfected",
    primaryText:
      "Acoustic wireless headphones engineered for effortless focus all day.",
    description: "Includes USB-C fast charging and protective travel case.",
    callToAction: "Shop Now",
    visualDirection: "Minimalist slate studio pedestal with warm rim light.",
    backgroundPrompt:
      "Sunlit minimalist stone pedestal backdrop with soft shadows and no text",
    suggestedLayout: {
      textPlacement: "bottom",
      productPlacement: "floating",
      colorPaletteSuggestion: ["#2563EB", "#FF4500"]
    },
    headlineAlternatives: ["Pure Fidelity Unlocked"],
    copyAlternatives: ["Crisp reference sound crafted for focus."]
  }

  let originalFetch: typeof global.fetch

  function mockStudioFetch() {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: { copy: mockCopy }
        })
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            image: {
              base64: sampleDataUrl.split(",")[1],
              dataUrl: sampleDataUrl,
              format: "webp",
              aspectRatio: "1:1",
              finishReason: "SUCCESS",
              width: 1024,
              height: 1024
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
              generatedAt: "2026-12-02T11:00:00Z",
              promptLength: mockCopy.backgroundPrompt.length
            }
          }
        })
      }) as any
  }

  async function advanceStudioToStep4(studio: ReturnType<typeof render>) {
    fireEvent.change(studio.getByLabelText(/Product Name/i), {
      target: { value: "Lumina Studio Pro" }
    })
    fireEvent.change(studio.getByLabelText(/Product Description/i), {
      target: {
        value: "Balanced wireless headphones tuned for clean studio focus."
      }
    })

    const step1Continue = studio.getByRole("button", {
      name: /Continue to Copy Generation/i
    })
    step1Continue.focus()
    fireEvent.click(step1Continue)

    await act(async () => {
      fireEvent.click(
        studio.getByRole("button", { name: /Generate Ad Copy with Cloudflare AI/i })
      )
    })

    const step2Continue = studio.getByRole("button", {
      name: /Continue to Background Generation/i
    })
    step2Continue.focus()
    fireEvent.click(step2Continue)

    await act(async () => {
      fireEvent.click(
        studio.getByRole("button", { name: /Generate Background with Stability AI/i })
      )
    })

    const step3Continue = studio.getByRole("button", {
      name: /Continue to Composition & Export/i
    })
    step3Continue.focus()
    fireEvent.click(step3Continue)
  }

  beforeEach(() => {
    jest.clearAllMocks()
    originalFetch = global.fetch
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

  afterEach(() => {
    global.fetch = originalFetch
  })

  it("preserves h1, provides landmark-labeled h2 step heading, and avoids focus stealing or announcing on initial mount", () => {
    const studio = render(<AdStudio workspaceId="ws-123" />)

    expect(document.activeElement).toBe(document.body)

    const pageHeading = studio.getByRole("heading", {
      level: 1,
      name: "AdCraft Advertisement Studio"
    })
    expect(pageHeading).toBeTruthy()

    const stepHeading = studio.getByRole("heading", {
      level: 2,
      name: "Step 1: Configuration & Assets"
    })
    expect(stepHeading.tabIndex).toBe(-1)
    expect(stepHeading.className).toContain("focus-visible:outline-none")
    expect(stepHeading.className).toContain("focus-visible:ring-2")

    const stepSection = studio.getByRole("region", {
      name: "Step 1: Configuration & Assets"
    })
    expect(stepSection.contains(stepHeading)).toBe(true)

    const announcement = studio.getByTestId("ad-studio-step-announcement")
    expect(announcement.getAttribute("aria-live")).toBe("polite")
    expect(announcement.getAttribute("aria-atomic")).toBe("true")
    expect(announcement.className).toContain("sr-only")
    expect(announcement.textContent).toBe("")
  })

  it("moves focus to the active step h2 heading, announces transitions, and resets scroll across Continue, Back, and Stepper navigation", async () => {
    mockStudioFetch()
    const studio = render(<AdStudio workspaceId="ws-123" />)
    const scrollContainer = studio.getByTestId("ad-studio-scroll-container")
    const announcement = studio.getByTestId("ad-studio-step-announcement")

    // Fill required Step 1 inputs and trigger Continue 1 -> 2
    fireEvent.change(studio.getByLabelText(/Product Name/i), {
      target: { value: "Lumina Studio Pro" }
    })
    fireEvent.change(studio.getByLabelText(/Product Description/i), {
      target: {
        value: "Balanced wireless headphones tuned for clean studio focus."
      }
    })

    const step1Continue = studio.getByRole("button", {
      name: /Continue to Copy Generation/i
    })
    step1Continue.focus()
    scrollContainer.scrollTop = 280
    fireEvent.click(step1Continue)

    const step2Heading = studio.getByRole("heading", {
      level: 2,
      name: "Step 2: Ad Copy Generation"
    })
    expect(document.activeElement).toBe(step2Heading)
    expect(step2Heading.tabIndex).toBe(-1)
    expect(scrollContainer.scrollTop).toBe(0)
    expect(announcement.textContent).toBe("Step 2 of 4: Ad Copy Generation")
    expect(
      studio.getByRole("region", { name: "Step 2: Ad Copy Generation" })
    ).toBeTruthy()

    // Generate copy, then advance Step 2 -> Step 3 via Continue
    await act(async () => {
      fireEvent.click(
        studio.getByRole("button", { name: /Generate Ad Copy with Cloudflare AI/i })
      )
    })

    const step2Continue = studio.getByRole("button", {
      name: /Continue to Background Generation/i
    })
    step2Continue.focus()
    fireEvent.click(step2Continue)

    const step3Heading = studio.getByRole("heading", {
      level: 2,
      name: "Step 3: Background Generation"
    })
    expect(document.activeElement).toBe(step3Heading)
    expect(announcement.textContent).toBe("Step 3 of 4: Background Generation")

    // Generate background, then advance Step 3 -> Step 4 via Continue
    await act(async () => {
      fireEvent.click(
        studio.getByRole("button", { name: /Generate Background with Stability AI/i })
      )
    })

    const step3Continue = studio.getByRole("button", {
      name: /Continue to Composition & Export/i
    })
    step3Continue.focus()
    scrollContainer.scrollTop = 360
    fireEvent.click(step3Continue)

    const step4Heading = studio.getByRole("heading", {
      level: 2,
      name: "Step 4: Composition & Export"
    })
    expect(document.activeElement).toBe(step4Heading)
    expect(scrollContainer.scrollTop).toBe(0)
    expect(announcement.textContent).toBe("Step 4 of 4: Composition & Export")

    // Back navigation: Step 4 -> Step 3 -> Step 2 -> Step 1
    const backToVisualBtn = studio.getAllByRole("button", {
      name: /Back to Background Generation/i
    })[0]
    backToVisualBtn.focus()
    fireEvent.click(backToVisualBtn)

    expect(document.activeElement).toBe(
      studio.getByRole("heading", {
        level: 2,
        name: "Step 3: Background Generation"
      })
    )
    expect(announcement.textContent).toBe("Step 3 of 4: Background Generation")

    const backToCopyBtn = studio.getAllByRole("button", {
      name: /Back to Ad Copy/i
    })[0]
    backToCopyBtn.focus()
    fireEvent.click(backToCopyBtn)

    expect(document.activeElement).toBe(
      studio.getByRole("heading", {
        level: 2,
        name: "Step 2: Ad Copy Generation"
      })
    )
    expect(announcement.textContent).toBe("Step 2 of 4: Ad Copy Generation")

    const backToConfigBtn = studio.getAllByRole("button", {
      name: /Back to Configuration/i
    })[0]
    backToConfigBtn.focus()
    fireEvent.click(backToConfigBtn)

    expect(document.activeElement).toBe(
      studio.getByRole("heading", {
        level: 2,
        name: "Step 1: Configuration & Assets"
      })
    )
    expect(announcement.textContent).toBe("Step 1 of 4: Configuration & Assets")
    expect(
      (studio.getByLabelText(/Product Name/i) as HTMLInputElement).value
    ).toBe("Lumina Studio Pro")

    // Enabled top stepper navigation moves focus from nav button to destination heading
    const step3StepperBtn = studio.getByRole("button", {
      name: /Step 3: Background Generation/i
    })
    step3StepperBtn.focus()
    fireEvent.click(step3StepperBtn)

    expect(document.activeElement).toBe(
      studio.getByRole("heading", {
        level: 2,
        name: "Step 3: Background Generation"
      })
    )
    expect(announcement.textContent).toBe("Step 3 of 4: Background Generation")

    const step4StepperBtn = studio.getByRole("button", {
      name: /Step 4: Composition & Export/i
    })
    step4StepperBtn.focus()
    fireEvent.click(step4StepperBtn)

    expect(document.activeElement).toBe(
      studio.getByRole("heading", {
        level: 2,
        name: "Step 4: Composition & Export"
      })
    )
    expect(announcement.textContent).toBe("Step 4 of 4: Composition & Export")

    // Clicking the already-active stepper button keeps focus cleanly on the button
    step4StepperBtn.focus()
    fireEvent.click(step4StepperBtn)
    expect(document.activeElement).toBe(step4StepperBtn)
  })

  it("does not interfere with Step 4 variation-manager focus on selection, rename, cancel, or deletion", async () => {
    mockStudioFetch()
    const studio = render(<AdStudio workspaceId="ws-123" />)
    await advanceStudioToStep4(studio)

    const step4Heading = studio.getByRole("heading", {
      level: 2,
      name: "Step 4: Composition & Export"
    })
    expect(document.activeElement).toBe(step4Heading)

    const announcement = studio.getByTestId("ad-studio-step-announcement")
    expect(announcement.textContent).toBe("Step 4 of 4: Composition & Export")

    // Create additional variations via Add Variation without returning focus to step heading
    const addVariationBtn = studio.getByRole("button", {
      name: /Add Variation/i
    })
    addVariationBtn.focus()
    fireEvent.click(addVariationBtn)

    const selectButtons = Array.from(
      studio.container.querySelectorAll('[data-testid^="select-variation-"]')
    ) as HTMLButtonElement[]
    expect(selectButtons.length).toBe(2)
    expect(document.activeElement).toBe(addVariationBtn)

    // Variation selection keeps focus on the variation card button
    const secondSelectBtn = selectButtons[1]
    secondSelectBtn.focus()
    fireEvent.click(secondSelectBtn)
    expect(secondSelectBtn.getAttribute("aria-pressed")).toBe("true")
    expect(document.activeElement).toBe(secondSelectBtn)

    // Rename moves focus to rename input and Escape restores focus to Rename button
    const renameButtons = studio.getAllByRole("button", {
      name: /^Rename /i
    }) as HTMLButtonElement[]
    const secondRenameBtn = renameButtons[1]
    const secondRenameLabel = secondRenameBtn.getAttribute("aria-label") || ""
    secondRenameBtn.focus()
    fireEvent.click(secondRenameBtn)

    const renameInput = studio.getByLabelText(
      secondRenameLabel
    ) as HTMLInputElement
    expect(document.activeElement).toBe(renameInput)

    fireEvent.keyDown(renameInput, { key: "Escape" })
    const restoredRenameBtn = studio.getByRole("button", {
      name: secondRenameLabel
    })
    expect(document.activeElement).toBe(restoredRenameBtn)

    // Variation deletion triggers AdVariationManager sibling selection focus recovery
    const deleteBtns = studio.getAllByRole("button", {
      name: /^Delete /i
    }) as HTMLButtonElement[]
    deleteBtns[0].focus()
    fireEvent.click(deleteBtns[0])

    const remainingSelectBtns = Array.from(
      studio.container.querySelectorAll('[data-testid^="select-variation-"]')
    ) as HTMLButtonElement[]
    expect(remainingSelectBtns.length).toBe(1)
    expect(document.activeElement).toBe(remainingSelectBtns[0])
    expect(announcement.textContent).toBe("Step 4 of 4: Composition & Export")
  })
})
