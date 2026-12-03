import React from "react"
import { act, fireEvent, render, renderHook } from "@testing-library/react"
import { AdStudio } from "@/components/adcraft/ad-studio"
import { AdStudioCopyStep } from "@/components/adcraft/ad-studio-copy-step"
import {
  initialEditableCopy,
  initialStudioConfig,
  useAdStudio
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

describe("Phase 5.5 Step 8C.1 — Step 2 Field Validation & Accessibility", () => {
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
    headlineAlternatives: [
      "Pure Fidelity Unlocked",
      "Crafted for Deep Focus"
    ],
    copyAlternatives: [
      "Crisp reference sound crafted for uninterrupted remote sessions."
    ]
  }

  let originalFetch: typeof global.fetch

  function mockCopySuccessFetch() {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          copy: mockCopy,
          metadata: {
            provider: "cloudflare",
            model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
            source: "ai"
          }
        }
      })
    }) as any
  }

  function mockCopyThenApiErrorFetch() {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            copy: mockCopy,
            metadata: {
              provider: "cloudflare",
              model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
              source: "ai"
            }
          }
        })
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        json: async () => ({
          success: false,
          code: "UPSTREAM_SERVICE_UNAVAILABLE",
          message:
            "Cloudflare Workers AI service is temporarily unavailable. Please try again shortly.",
          diagnostics: {
            provider: "cloudflare",
            upstreamStatus: 503
          }
        })
      }) as any
  }

  async function advanceToPopulatedStep2(studio: ReturnType<typeof render>) {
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
        studio.getByRole("button", {
          name: /Generate Ad Copy with Cloudflare AI/i
        })
      )
    })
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

  it("wires aria-invalid, aria-describedby, inline errors, background prompt help preservation, and DOM-order focus across all five Step 2 fields", async () => {
    mockCopySuccessFetch()
    const studio = render(<AdStudio workspaceId="ws-123" />)
    await advanceToPopulatedStep2(studio)

    const headlineInput = studio.getByLabelText(/Headline/i) as HTMLInputElement
    const primaryTextInput = studio.getByLabelText(
      /Primary Text \(Body Copy\)/i
    ) as HTMLTextAreaElement
    const descriptionInput = studio.getByLabelText(
      /Description \(Subtext \/ Feature Hook\)/i
    ) as HTMLTextAreaElement
    const ctaInput = studio.getByLabelText(
      /Call to Action \(Button Text\)/i
    ) as HTMLInputElement
    const bgPromptInput = studio.getByLabelText(
      /AI Background Prompt/i
    ) as HTMLTextAreaElement
    const continueBtn = studio.getByRole("button", {
      name: /Continue to Background Generation/i
    })
    const announcement = studio.getByTestId("ad-studio-step-announcement")

    expect(bgPromptInput.getAttribute("aria-describedby")).toBe(
      "copy-backgroundPrompt-help"
    )

    // Make all 5 fields invalid simultaneously
    fireEvent.change(headlineInput, { target: { value: "" } })
    fireEvent.change(primaryTextInput, { target: { value: "Short" } })
    fireEvent.change(descriptionInput, { target: { value: "Tiny" } })
    fireEvent.change(ctaInput, { target: { value: "X" } })
    fireEvent.change(bgPromptInput, { target: { value: "Too short" } })

    continueBtn.focus()
    fireEvent.click(continueBtn)

    // All 5 fields carry ARIA associations & inline errors
    expect(headlineInput.getAttribute("aria-invalid")).toBe("true")
    expect(headlineInput.getAttribute("aria-describedby")).toBe(
      "copy-headline-error"
    )
    expect(
      studio.container.querySelector("#copy-headline-error")?.textContent
    ).toBe("Headline is required")

    expect(primaryTextInput.getAttribute("aria-invalid")).toBe("true")
    expect(primaryTextInput.getAttribute("aria-describedby")).toBe(
      "copy-primaryText-error"
    )
    expect(
      studio.container.querySelector("#copy-primaryText-error")?.textContent
    ).toBe("Primary text must be at least 10 characters")

    expect(descriptionInput.getAttribute("aria-invalid")).toBe("true")
    expect(descriptionInput.getAttribute("aria-describedby")).toBe(
      "copy-description-error"
    )
    expect(
      studio.container.querySelector("#copy-description-error")?.textContent
    ).toBe("Description must be at least 5 characters")

    expect(ctaInput.getAttribute("aria-invalid")).toBe("true")
    expect(ctaInput.getAttribute("aria-describedby")).toBe(
      "copy-callToAction-error"
    )
    expect(
      studio.container.querySelector("#copy-callToAction-error")?.textContent
    ).toBe("Call to action must be at least 2 characters")

    expect(bgPromptInput.getAttribute("aria-invalid")).toBe("true")
    expect(bgPromptInput.getAttribute("aria-describedby")).toBe(
      "copy-backgroundPrompt-error copy-backgroundPrompt-help"
    )
    expect(
      studio.container.querySelector("#copy-backgroundPrompt-error")?.textContent
    ).toBe("Background prompt must be at least 10 characters")
    expect(
      studio.container.querySelector("#copy-backgroundPrompt-help")
    ).toBeTruthy()

    // Focus moves to first invalid field (#copy-headline) & live region announces error
    expect(document.activeElement).toBe(headlineInput)
    expect(announcement.textContent).toBe(
      "Step 2 validation error: Headline is required"
    )

    // Fix field 1 -> Continue focuses field 2 (#copy-primaryText)
    fireEvent.change(headlineInput, { target: { value: mockCopy.headline } })
    continueBtn.focus()
    fireEvent.click(continueBtn)
    expect(document.activeElement).toBe(primaryTextInput)
    expect(announcement.textContent).toBe(
      "Step 2 validation error: Primary text must be at least 10 characters"
    )

    // Fix field 2 -> Continue focuses field 3 (#copy-description)
    fireEvent.change(primaryTextInput, {
      target: { value: mockCopy.primaryText }
    })
    continueBtn.focus()
    fireEvent.click(continueBtn)
    expect(document.activeElement).toBe(descriptionInput)
    expect(announcement.textContent).toBe(
      "Step 2 validation error: Description must be at least 5 characters"
    )

    // Fix field 3 -> Continue focuses field 4 (#copy-callToAction)
    fireEvent.change(descriptionInput, {
      target: { value: mockCopy.description }
    })
    continueBtn.focus()
    fireEvent.click(continueBtn)
    expect(document.activeElement).toBe(ctaInput)
    expect(announcement.textContent).toBe(
      "Step 2 validation error: Call to action must be at least 2 characters"
    )

    // Fix field 4 -> Continue focuses field 5 (#copy-backgroundPrompt)
    fireEvent.change(ctaInput, { target: { value: mockCopy.callToAction } })
    continueBtn.focus()
    fireEvent.click(continueBtn)
    expect(document.activeElement).toBe(bgPromptInput)
    expect(announcement.textContent).toBe(
      "Step 2 validation error: Background prompt must be at least 10 characters"
    )

    // Fix field 5 -> aria-describedby restores to help-only and Step 8A transitions cleanly
    fireEvent.change(bgPromptInput, {
      target: { value: mockCopy.backgroundPrompt }
    })
    expect(bgPromptInput.getAttribute("aria-invalid")).toBe("false")
    expect(bgPromptInput.getAttribute("aria-describedby")).toBe(
      "copy-backgroundPrompt-help"
    )

    continueBtn.focus()
    fireEvent.click(continueBtn)

    const step3Heading = studio.getByRole("heading", {
      level: 2,
      name: "Step 3: Background Generation"
    })
    expect(document.activeElement).toBe(step3Heading)
    expect(announcement.textContent).toBe("Step 3 of 4: Background Generation")
  })

  it("handles Step 2 stepper validation attempts consistently with Continue", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: { copy: mockCopy }
        })
      }) as any

    const studio = render(<AdStudio workspaceId="ws-123" />)
    await advanceToPopulatedStep2(studio)

    const headlineInput = studio.getByLabelText(/Headline/i) as HTMLInputElement
    const bgPromptInput = studio.getByLabelText(
      /AI Background Prompt/i
    ) as HTMLTextAreaElement
    fireEvent.change(headlineInput, { target: { value: "" } })
    fireEvent.change(bgPromptInput, { target: { value: "" } })

    const step3StepperBtn = studio.getByRole("button", {
      name: /Step 3: Background Generation/i
    })
    step3StepperBtn.focus()
    fireEvent.click(step3StepperBtn)

    expect(document.activeElement).toBe(headlineInput)
    expect(headlineInput.getAttribute("aria-invalid")).toBe("true")
    expect(bgPromptInput.getAttribute("aria-invalid")).toBe("true")
    expect(
      studio.getByTestId("ad-studio-step-announcement").textContent
    ).toBe("Step 2 validation error: Headline is required")
  })

  it("triggers repeated announcement DOM mutations on consecutive identical Step 2 Continue failures", async () => {
    mockCopySuccessFetch()
    const studio = render(<AdStudio workspaceId="ws-123" />)
    await advanceToPopulatedStep2(studio)

    const liveRegion = studio.getByTestId("ad-studio-step-announcement")
    const observedMutations: MutationRecord[] = []
    const observer = new MutationObserver(mutations => {
      observedMutations.push(...mutations)
    })
    observer.observe(liveRegion, {
      childList: true,
      characterData: true,
      subtree: true
    })

    const headlineInput = studio.getByLabelText(/Headline/i) as HTMLInputElement
    const continueBtn = studio.getByRole("button", {
      name: /Continue to Background Generation/i
    })

    fireEvent.change(headlineInput, { target: { value: "" } })

    continueBtn.focus()
    fireEvent.click(continueBtn)
    await act(async () => {
      await Promise.resolve()
    })

    const firstChildNode = liveRegion.firstChild
    expect(document.activeElement).toBe(headlineInput)
    expect(liveRegion.textContent).toBe(
      "Step 2 validation error: Headline is required"
    )
    expect(observedMutations.length).toBeGreaterThan(0)

    const mutationsAfterFirst = observedMutations.length

    continueBtn.focus()
    fireEvent.click(continueBtn)
    await act(async () => {
      await Promise.resolve()
    })

    const secondChildNode = liveRegion.firstChild
    expect(document.activeElement).toBe(headlineInput)
    expect(liveRegion.textContent).toBe(
      "Step 2 validation error: Headline is required"
    )
    expect(observedMutations.length).toBeGreaterThan(mutationsAfterFirst)
    expect(secondChildNode).not.toBe(firstChildNode)

    observer.disconnect()
  })

  it("clears only the edited field error on typing without stealing focus", async () => {
    mockCopySuccessFetch()
    const studio = render(<AdStudio workspaceId="ws-123" />)
    await advanceToPopulatedStep2(studio)

    const headlineInput = studio.getByLabelText(/Headline/i) as HTMLInputElement
    const primaryTextInput = studio.getByLabelText(
      /Primary Text \(Body Copy\)/i
    ) as HTMLTextAreaElement
    const continueBtn = studio.getByRole("button", {
      name: /Continue to Background Generation/i
    })

    fireEvent.change(headlineInput, { target: { value: "" } })
    fireEvent.change(primaryTextInput, { target: { value: "Short" } })

    continueBtn.focus()
    fireEvent.click(continueBtn)

    expect(document.activeElement).toBe(headlineInput)
    expect(headlineInput.getAttribute("aria-invalid")).toBe("true")
    expect(primaryTextInput.getAttribute("aria-invalid")).toBe("true")

    // Type into Primary Text while Headline stays invalid -> only Primary Text error clears, focus remains on Primary Text
    primaryTextInput.focus()
    fireEvent.change(primaryTextInput, {
      target: { value: mockCopy.primaryText }
    })

    expect(primaryTextInput.getAttribute("aria-invalid")).toBe("false")
    expect(
      studio.container.querySelector("#copy-primaryText-error")
    ).toBeNull()
    expect(headlineInput.getAttribute("aria-invalid")).toBe("true")
    expect(
      studio.container.querySelector("#copy-headline-error")?.textContent
    ).toBe("Headline is required")
    expect(document.activeElement).toBe(primaryTextInput)
  })

  it("clears only the matching validation error when selecting headline or copy alternatives without stealing focus", async () => {
    mockCopySuccessFetch()
    const studio = render(<AdStudio workspaceId="ws-123" />)
    await advanceToPopulatedStep2(studio)

    const headlineInput = studio.getByLabelText(/Headline/i) as HTMLInputElement
    const primaryTextInput = studio.getByLabelText(
      /Primary Text \(Body Copy\)/i
    ) as HTMLTextAreaElement
    const continueBtn = studio.getByRole("button", {
      name: /Continue to Background Generation/i
    })

    fireEvent.change(headlineInput, { target: { value: "" } })
    fireEvent.change(primaryTextInput, { target: { value: "" } })

    continueBtn.focus()
    fireEvent.click(continueBtn)
    expect(headlineInput.getAttribute("aria-invalid")).toBe("true")
    expect(primaryTextInput.getAttribute("aria-invalid")).toBe("true")

    const headlineChip = studio.getByRole("button", {
      name: "Pure Fidelity Unlocked"
    })
    headlineChip.focus()
    fireEvent.click(headlineChip)

    expect(headlineInput.value).toBe("Pure Fidelity Unlocked")
    expect(headlineInput.getAttribute("aria-invalid")).toBe("false")
    expect(studio.container.querySelector("#copy-headline-error")).toBeNull()
    expect(primaryTextInput.getAttribute("aria-invalid")).toBe("true")
    expect(document.activeElement).toBe(headlineChip)

    const copyChip = studio.getByRole("button", {
      name: "Crisp reference sound crafted for uninterrupted remote sessions."
    })
    copyChip.focus()
    fireEvent.click(copyChip)

    expect(primaryTextInput.value).toBe(
      "Crisp reference sound crafted for uninterrupted remote sessions."
    )
    expect(primaryTextInput.getAttribute("aria-invalid")).toBe("false")
    expect(
      studio.container.querySelector("#copy-primaryText-error")
    ).toBeNull()
    expect(document.activeElement).toBe(copyChip)
  })

  it("omits AI retry/provider-switch/template buttons for pure Step 2 field validation errors while preserving them for copy-generation API errors", async () => {
    mockCopyThenApiErrorFetch()
    const studio = render(<AdStudio workspaceId="ws-123" />)
    await advanceToPopulatedStep2(studio)

    const headlineInput = studio.getByLabelText(/Headline/i) as HTMLInputElement
    fireEvent.change(headlineInput, { target: { value: "" } })

    fireEvent.click(
      studio.getByRole("button", {
        name: /Continue to Background Generation/i
      })
    )

    expect(
      studio.container.querySelector("#copy-headline-error")?.textContent
    ).toBe("Headline is required")
    expect(studio.queryByRole("button", { name: /Retry Cloudflare AI/i })).toBeNull()
    expect(studio.queryByRole("button", { name: /Use Backup: Google Gemini/i })).toBeNull()
    expect(studio.queryByRole("button", { name: /Use Template Draft \(Non-AI\)/i })).toBeNull()

    // Fix field and trigger genuine API failure on Regenerate Copy
    fireEvent.change(headlineInput, { target: { value: mockCopy.headline } })
    await act(async () => {
      fireEvent.click(
        studio.getByRole("button", { name: /Regenerate Copy/i })
      )
    })

    expect(headlineInput.getAttribute("aria-invalid")).toBe("false")
    expect(
      studio.getByRole("button", { name: /Retry Cloudflare AI/i })
    ).toBeTruthy()
    expect(
      studio.getByRole("button", { name: /Use Backup: Google Gemini/i })
    ).toBeTruthy()
    expect(
      studio.getByRole("button", { name: /Use Template Draft \(Non-AI\)/i })
    ).toBeTruthy()
  })

  it("preserves standalone AdStudioCopyStep compatibility and manages copyFieldErrors cleanly on validateStep2, clearCopyErrorState, background sync, and reset", () => {
    // Standalone render compatibility without validationAttemptCount / copyFieldErrors
    const standalone = render(
      <AdStudioCopyStep
        workspaceId="ws-123"
        config={{ ...initialStudioConfig, productName: "Nova Headphones" }}
        generatedCopy={mockCopy}
        editableCopy={{
          headline: mockCopy.headline,
          primaryText: mockCopy.primaryText,
          description: mockCopy.description,
          callToAction: mockCopy.callToAction,
          backgroundPrompt: mockCopy.backgroundPrompt
        }}
        isGeneratingCopy={false}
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
    expect(document.activeElement).toBe(document.body)
    expect(
      standalone
        .getByLabelText(/AI Background Prompt/i)
        .getAttribute("aria-describedby")
    ).toBe("copy-backgroundPrompt-help")

    // Hook state lifecycle for copyFieldErrors & shared backgroundPrompt
    const { result } = renderHook(() =>
      useAdStudio({
        currentStep: 2,
        config: {
          ...initialStudioConfig,
          productName: "Valid Product",
          productDescription: "Valid description text"
        },
        generatedCopy: mockCopy,
        editableCopy: {
          ...initialEditableCopy
        }
      })
    )

    let valid = true
    act(() => {
      valid = result.current.validateStep2()
    })
    expect(valid).toBe(false)
    expect(Object.keys(result.current.copyFieldErrors)).toEqual([
      "headline",
      "primaryText",
      "description",
      "callToAction",
      "backgroundPrompt"
    ])

    // Editing backgroundPrompt via Step 3 handler clears only backgroundPrompt error without dropping unrelated Step 2 field errors
    act(() => {
      result.current.handleBackgroundPromptChange(mockCopy.backgroundPrompt)
    })
    expect(result.current.copyFieldErrors.backgroundPrompt).toBeUndefined()
    expect(result.current.copyFieldErrors.headline).toBe("Headline is required")

    // Reset clears copyFieldErrors completely
    act(() => {
      result.current.reset()
    })
    expect(result.current.copyFieldErrors).toEqual({})
    expect(result.current.copyGenerationError).toBeNull()
  })
})
