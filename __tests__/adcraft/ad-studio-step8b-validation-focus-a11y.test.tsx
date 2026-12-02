import React from "react"
import { act, fireEvent, render } from "@testing-library/react"
import { AdStudio } from "@/components/adcraft/ad-studio"
import { AdStudioConfigStep } from "@/components/adcraft/ad-studio-config-step"
import {
  initialAsset,
  initialStudioConfig
} from "@/lib/adcraft/use-ad-studio"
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

describe("Phase 5.5 Step 8B — Validation Failure Focus Management", () => {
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

  function mockCopyAndVisualFetch() {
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
              generatedAt: "2026-12-02T12:00:00Z",
              promptLength: mockCopy.backgroundPrompt.length
            }
          }
        })
      }) as any
  }

  async function advanceStudioToStep3(studio: ReturnType<typeof render>) {
    fireEvent.change(studio.getByLabelText(/Product Name/i), {
      target: { value: "Lumina Studio Pro" }
    })
    fireEvent.change(studio.getByLabelText(/Product Description/i), {
      target: {
        value: "Balanced wireless headphones tuned for clean studio focus."
      }
    })
    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Copy Generation/i })
    )

    await act(async () => {
      fireEvent.click(
        studio.getByRole("button", { name: /Generate Ad Copy with Cloudflare AI/i })
      )
    })

    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Background Generation/i })
    )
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

  it("focuses the first invalid Step 1 field in visual DOM order without opening Commercial Details unnecessarily", () => {
    const studio = render(<AdStudio workspaceId="ws-123" />)

    const productNameInput = studio.getByLabelText(/Product Name/i) as HTMLInputElement
    const productDescInput = studio.getByLabelText(
      /Product Description/i
    ) as HTMLTextAreaElement
    const commercialTrigger = studio.getByRole("button", {
      name: /Commercial Details & Campaign Settings/i
    })
    const continueBtn = studio.getByRole("button", {
      name: /Continue to Copy Generation/i
    })

    // Both Product Name & Product Description empty -> Product Name is first
    continueBtn.focus()
    fireEvent.click(continueBtn)

    expect(document.activeElement).toBe(productNameInput)
    expect(productNameInput.getAttribute("aria-invalid")).toBe("true")
    expect(productNameInput.getAttribute("aria-describedby")).toBe(
      "productName-error"
    )
    expect(commercialTrigger.getAttribute("aria-expanded")).toBe("false")
    expect(
      studio.container.querySelector("#commercial-details-panel")
    ).toBeNull()

    // Fix Product Name, leave Product Description empty -> Product Description is focused
    fireEvent.change(productNameInput, {
      target: { value: "Lumina Studio Pro" }
    })
    continueBtn.focus()
    fireEvent.click(continueBtn)

    expect(document.activeElement).toBe(productDescInput)
    expect(productDescInput.getAttribute("aria-invalid")).toBe("true")
    expect(productDescInput.getAttribute("aria-describedby")).toBe(
      "productDescription-error"
    )
    expect(commercialTrigger.getAttribute("aria-expanded")).toBe("false")
  })

  it("does not expand Commercial Details when an earlier outside field is invalid, even if a commercial field also has an error", () => {
    const studio = render(<AdStudio workspaceId="ws-123" />)

    const commercialTrigger = studio.getByRole("button", {
      name: /Commercial Details & Campaign Settings/i
    })
    fireEvent.click(commercialTrigger)
    expect(commercialTrigger.getAttribute("aria-expanded")).toBe("true")

    const brandInput = studio.getByLabelText("Brand Name") as HTMLInputElement
    fireEvent.change(brandInput, { target: { value: "B".repeat(101) } })

    // Collapse Commercial Details before attempting Continue with blank Product Name
    fireEvent.click(commercialTrigger)
    expect(commercialTrigger.getAttribute("aria-expanded")).toBe("false")

    const continueBtn = studio.getByRole("button", {
      name: /Continue to Copy Generation/i
    })
    continueBtn.focus()
    fireEvent.click(continueBtn)

    expect(document.activeElement).toBe(studio.getByLabelText(/Product Name/i))
    expect(commercialTrigger.getAttribute("aria-expanded")).toBe("false")
    expect(
      studio.container.querySelector("#commercial-details-panel")
    ).toBeNull()
  })

  it("expands collapsed Commercial Details when its field is the first invalid field, focuses it cleanly, and avoids focusing disabled feature input", () => {
    const studio = render(<AdStudio workspaceId="ws-123" />)

    fireEvent.change(studio.getByLabelText(/Product Name/i), {
      target: { value: "Lumina Studio Pro" }
    })
    fireEvent.change(studio.getByLabelText(/Product Description/i), {
      target: {
        value: "Balanced wireless headphones tuned for studio reference sound."
      }
    })

    const commercialTrigger = studio.getByRole("button", {
      name: /Commercial Details & Campaign Settings/i
    })
    fireEvent.click(commercialTrigger)

    fireEvent.change(studio.getByLabelText("Brand Name"), {
      target: { value: "B".repeat(101) }
    })
    fireEvent.change(studio.getByLabelText("Price Display"), {
      target: { value: "P".repeat(51) }
    })

    // User collapses panel again
    fireEvent.click(commercialTrigger)
    expect(commercialTrigger.getAttribute("aria-expanded")).toBe("false")

    const continueBtn = studio.getByRole("button", {
      name: /Continue to Copy Generation/i
    })
    continueBtn.focus()
    fireEvent.click(continueBtn)

    expect(commercialTrigger.getAttribute("aria-expanded")).toBe("true")
    const remountedBrandInput = studio.getByLabelText(
      "Brand Name"
    ) as HTMLInputElement
    expect(document.activeElement).toBe(remountedBrandInput)
    expect(remountedBrandInput.getAttribute("aria-invalid")).toBe("true")
    expect(remountedBrandInput.getAttribute("aria-describedby")).toBe(
      "brandName-error"
    )
    expect(studio.getByText("Brand name cannot exceed 100 characters")).toBeTruthy()

    // User-controlled toggle still allows collapsing when desired
    fireEvent.click(commercialTrigger)
    expect(commercialTrigger.getAttribute("aria-expanded")).toBe("false")

    // Verify disabled #featureInput (>10 features) is never focused; enabled remove button receives focus instead
    const elevenFeatures = Array.from({ length: 11 }, (_, idx) => `Feature ${idx + 1}`)
    const standalone = render(
      <AdStudioConfigStep
        config={{
          ...initialStudioConfig,
          productName: "Lumina",
          productDescription: "Studio reference headphones",
          productFeatures: elevenFeatures
        }}
        productImage={initialAsset}
        logoImage={initialAsset}
        validationErrors={{
          productFeatures: "Maximum 10 product features allowed"
        }}
        validationAttemptCount={1}
        onConfigChange={jest.fn()}
        onProductImageSelect={jest.fn().mockResolvedValue(true)}
        onProductImageRemove={jest.fn()}
        onLogoImageSelect={jest.fn().mockResolvedValue(true)}
        onLogoImageRemove={jest.fn()}
        onContinue={jest.fn()}
      />
    )

    const featureInput = standalone.getByLabelText(
      /Key Product Features/i
    ) as HTMLInputElement
    expect(featureInput.disabled).toBe(true)
    expect(document.activeElement).not.toBe(featureInput)
    expect(document.activeElement).toBe(
      standalone.getByRole("button", { name: "Remove feature Feature 1" })
    )
  })

  it("focuses the first invalid Step 3 field and expands Advanced Options only when an advanced control is the first invalid field", async () => {
    mockCopyAndVisualFetch()
    const studio = render(<AdStudio workspaceId="ws-123" />)
    await advanceStudioToStep3(studio)

    const promptInput = studio.getByLabelText(
      /Background Generation Prompt/i
    ) as HTMLTextAreaElement
    const advancedTrigger = studio.getByRole("button", {
      name: /Advanced Generation Options/i
    })
    expect(advancedTrigger.getAttribute("aria-expanded")).toBe("false")

    // 1. With valid prompt & collapsed invalid seed -> Continue expands Advanced Options and focuses seed input
    fireEvent.click(advancedTrigger)
    fireEvent.change(studio.getByLabelText(/Generation Seed/i), {
      target: { value: "invalid-seed" }
    })
    fireEvent.click(advancedTrigger)
    expect(advancedTrigger.getAttribute("aria-expanded")).toBe("false")

    const continueStep3Btn = studio.getByRole("button", {
      name: /Continue to Composition & Export/i
    })
    continueStep3Btn.focus()
    fireEvent.click(continueStep3Btn)

    expect(advancedTrigger.getAttribute("aria-expanded")).toBe("true")
    const seedInput = studio.getByLabelText(
      /Generation Seed/i
    ) as HTMLInputElement
    expect(document.activeElement).toBe(seedInput)
    expect(seedInput.getAttribute("aria-invalid")).toBe("true")
    expect(seedInput.getAttribute("aria-describedby")).toBe("visual-seed-error")

    // 2. Clearing invalid seed restores collapsed state (since user hadn't manually kept it open),
    // and non-advanced blocker (!selectedBackground) keeps Advanced Options closed and focuses Step 3 alert banner
    fireEvent.change(seedInput, { target: { value: "" } })
    expect(advancedTrigger.getAttribute("aria-expanded")).toBe("false")

    continueStep3Btn.focus()
    fireEvent.click(continueStep3Btn)
    expect(advancedTrigger.getAttribute("aria-expanded")).toBe("false")
    expect(document.activeElement?.getAttribute("role")).toBe("alert")
    expect(document.activeElement?.textContent).toContain(
      "Please generate a background image before proceeding to composition."
    )

    // 3. Primary prompt error + invalid seed -> prompt gets focus and Advanced Options stays collapsed
    fireEvent.click(advancedTrigger)
    fireEvent.change(studio.getByLabelText(/Generation Seed/i), {
      target: { value: "invalid-seed" }
    })
    fireEvent.click(advancedTrigger)
    expect(advancedTrigger.getAttribute("aria-expanded")).toBe("false")

    fireEvent.change(promptInput, { target: { value: "Short" } })
    const generateBtn = studio.getByRole("button", {
      name: /Generate Background with Stability AI/i
    })
    generateBtn.focus()
    await act(async () => {
      fireEvent.click(generateBtn)
    })

    expect(document.activeElement).toBe(promptInput)
    expect(promptInput.getAttribute("aria-invalid")).toBe("true")
    expect(advancedTrigger.getAttribute("aria-expanded")).toBe("false")
    expect(
      studio.container.querySelector("#visual-advanced-options")
    ).toBeNull()
  })

  it("prioritizes Step 3 seed validation error focus and announcement over a prior missing-background navigation blocker", async () => {
    mockCopyAndVisualFetch()
    const studio = render(<AdStudio workspaceId="ws-123" />)
    await advanceStudioToStep3(studio)

    const continueBtn = studio.getByRole("button", {
      name: /Continue to Composition & Export/i
    })
    continueBtn.focus()
    await act(async () => {
      fireEvent.click(continueBtn)
    })

    const announcement = studio.getByTestId("ad-studio-step-announcement")
    expect(announcement.textContent).toBe(
      "Step 3 validation error: Please generate a background image before proceeding to composition."
    )
    expect(document.activeElement?.getAttribute("role")).toBe("alert")
    expect(document.activeElement?.textContent).toContain(
      "Please generate a background image before proceeding to composition."
    )

    const advancedTrigger = studio.getByRole("button", {
      name: /Advanced Generation Options/i
    })
    await act(async () => {
      fireEvent.click(advancedTrigger)
    })

    const seedInput = studio.getByLabelText(
      /Generation Seed/i
    ) as HTMLInputElement
    await act(async () => {
      fireEvent.change(seedInput, { target: { value: "bad-seed" } })
    })

    const generateBtn = studio.getByRole("button", {
      name: /Generate Background with Stability AI/i
    })
    generateBtn.focus()
    await act(async () => {
      fireEvent.click(generateBtn)
    })

    expect(document.activeElement).toBe(seedInput)
    expect(seedInput.getAttribute("aria-invalid")).toBe("true")
    expect(seedInput.getAttribute("aria-describedby")).toBe("visual-seed-error")
    expect(announcement.textContent).toBe(
      "Step 3 validation error: Seed must be a non-negative whole integer"
    )
    expect(studio.queryByText(/Cannot Change Studio Step/i)).toBeNull()
  })

  it("prioritizes Step 3 negative prompt validation error over a prior missing-background blocker and restores missing-background Continue focus once valid", async () => {
    mockCopyAndVisualFetch()
    const studio = render(<AdStudio workspaceId="ws-123" />)
    await advanceStudioToStep3(studio)

    const continueBtn = studio.getByRole("button", {
      name: /Continue to Composition & Export/i
    })
    continueBtn.focus()
    await act(async () => {
      fireEvent.click(continueBtn)
    })

    const announcement = studio.getByTestId("ad-studio-step-announcement")
    expect(announcement.textContent).toBe(
      "Step 3 validation error: Please generate a background image before proceeding to composition."
    )

    const advancedTrigger = studio.getByRole("button", {
      name: /Advanced Generation Options/i
    })
    await act(async () => {
      fireEvent.click(advancedTrigger)
    })

    const negPromptInput = studio.getByLabelText(
      /Additional Exclusions/i
    ) as HTMLTextAreaElement
    await act(async () => {
      fireEvent.change(negPromptInput, { target: { value: "X".repeat(501) } })
    })

    const generateBtn = studio.getByRole("button", {
      name: /Generate Background with Stability AI/i
    })
    generateBtn.focus()
    await act(async () => {
      fireEvent.click(generateBtn)
    })

    expect(document.activeElement).toBe(negPromptInput)
    expect(negPromptInput.getAttribute("aria-invalid")).toBe("true")
    expect(negPromptInput.getAttribute("aria-describedby")).toBe(
      "visual-negative-prompt-error"
    )
    expect(announcement.textContent).toBe(
      "Step 3 validation error: Negative prompt cannot exceed 500 characters"
    )
    expect(studio.queryByText(/Cannot Change Studio Step/i)).toBeNull()

    await act(async () => {
      fireEvent.change(negPromptInput, { target: { value: "" } })
    })
    continueBtn.focus()
    await act(async () => {
      fireEvent.click(continueBtn)
    })

    expect(document.activeElement?.getAttribute("role")).toBe("alert")
    expect(document.activeElement?.textContent).toContain(
      "Please generate a background image before proceeding to composition."
    )
    expect(announcement.textContent).toBe(
      "Step 3 validation error: Please generate a background image before proceeding to composition."
    )
  })

  it("can announce repeated identical validation errors consecutively using a single live region", async () => {
    const studio = render(<AdStudio workspaceId="ws-123" />)

    const announcements = studio.getAllByTestId("ad-studio-step-announcement")
    expect(announcements).toHaveLength(1)
    const liveRegion = announcements[0]

    const observedMutations: MutationRecord[] = []
    const observer = new MutationObserver(mutations => {
      observedMutations.push(...mutations)
    })
    observer.observe(liveRegion, {
      childList: true,
      characterData: true,
      subtree: true
    })

    const continueBtn = studio.getByRole("button", {
      name: /Continue to Copy Generation/i
    })
    const productNameInput = studio.getByLabelText(/Product Name/i)

    // Attempt 1
    continueBtn.focus()
    fireEvent.click(continueBtn)
    await act(async () => {
      await Promise.resolve()
    })
    const firstChildNode = liveRegion.firstChild
    expect(document.activeElement).toBe(productNameInput)
    expect(liveRegion.textContent).toBe(
      "Step 1 validation error: Product name is required"
    )
    expect(observedMutations.length).toBeGreaterThan(0)

    const mutationsAfterFirst = observedMutations.length

    // Attempt 2 with the exact same invalid state
    continueBtn.focus()
    fireEvent.click(continueBtn)
    await act(async () => {
      await Promise.resolve()
    })
    const secondChildNode = liveRegion.firstChild
    expect(document.activeElement).toBe(productNameInput)
    expect(liveRegion.textContent).toBe(
      "Step 1 validation error: Product name is required"
    )
    expect(observedMutations.length).toBeGreaterThan(mutationsAfterFirst)
    expect(secondChildNode).not.toBe(firstChildNode)

    observer.disconnect()
  })

  it("never steals focus during ordinary typing and preserves Step 8A successful transition focus after fixing errors", async () => {
    mockCopyAndVisualFetch()
    const studio = render(<AdStudio workspaceId="ws-123" />)

    const productNameInput = studio.getByLabelText(
      /Product Name/i
    ) as HTMLInputElement
    const continueBtn = studio.getByRole("button", {
      name: /Continue to Copy Generation/i
    })

    // Fail Step 1 with both Product Name and Product Description invalid -> Product Name gets focus
    continueBtn.focus()
    fireEvent.click(continueBtn)
    expect(document.activeElement).toBe(productNameInput)

    // Typing into Product Name clears its error while Product Description remains invalid -> focus stays in Product Name
    fireEvent.change(productNameInput, { target: { value: "L" } })
    expect(productNameInput.getAttribute("aria-invalid")).toBe("false")
    expect(document.activeElement).toBe(productNameInput)

    // Complete Step 1 -> successful Continue moves focus to Step 2 heading (Step 8A preserved)
    fireEvent.change(productNameInput, {
      target: { value: "Lumina Studio Pro" }
    })
    fireEvent.change(studio.getByLabelText(/Product Description/i), {
      target: {
        value: "Balanced wireless headphones tuned for clean studio focus."
      }
    })
    continueBtn.focus()
    fireEvent.click(continueBtn)

    const step2Heading = studio.getByRole("heading", {
      level: 2,
      name: "Step 2: Ad Copy Generation"
    })
    expect(document.activeElement).toBe(step2Heading)
    expect(
      studio.getByTestId("ad-studio-step-announcement").textContent
    ).toBe("Step 2 of 4: Ad Copy Generation")

    // Generate copy and advance to Step 3
    await act(async () => {
      fireEvent.click(
        studio.getByRole("button", { name: /Generate Ad Copy with Cloudflare AI/i })
      )
    })
    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Background Generation/i })
    )

    // Fail Step 3 with short prompt + invalid seed -> typing in prompt must NOT steal focus
    const promptInput = studio.getByLabelText(
      /Background Generation Prompt/i
    ) as HTMLTextAreaElement
    fireEvent.click(
      studio.getByRole("button", { name: /Advanced Generation Options/i })
    )
    fireEvent.change(studio.getByLabelText(/Generation Seed/i), {
      target: { value: "abc" }
    })
    fireEvent.change(promptInput, { target: { value: "Bad" } })
    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Composition & Export/i })
    )
    expect(document.activeElement).toBe(promptInput)

    fireEvent.change(promptInput, { target: { value: "Bad prompt update" } })
    expect(document.activeElement).toBe(promptInput)

    // Fix Step 3 fields, generate background, and verify Step 3 -> Step 4 heading focus
    fireEvent.change(studio.getByLabelText(/Generation Seed/i), {
      target: { value: "42" }
    })
    fireEvent.change(promptInput, {
      target: { value: mockCopy.backgroundPrompt }
    })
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

    const step4Heading = studio.getByRole("heading", {
      level: 2,
      name: "Step 4: Composition & Export"
    })
    expect(document.activeElement).toBe(step4Heading)
    expect(
      studio.getByTestId("ad-studio-step-announcement").textContent
    ).toBe("Step 4 of 4: Composition & Export")
  })
})
