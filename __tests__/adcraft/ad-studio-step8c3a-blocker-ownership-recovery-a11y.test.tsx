import React from "react"
import { act, fireEvent, render, renderHook } from "@testing-library/react"
import { AdStudio } from "@/components/adcraft/ad-studio"
import {
  AdStudioState,
  GeneratedBackgroundItem,
  initialStudioConfig,
  resolveStep2ValidationBlocker,
  useAdStudio
} from "@/lib/adcraft/use-ad-studio"
import { GeneratedAdCopy } from "@/types/adcraft"

let mockInitialHookStateOverride: Partial<AdStudioState> | undefined

jest.mock("../../lib/adcraft/use-ad-studio", () => {
  const actual = jest.requireActual("../../lib/adcraft/use-ad-studio")
  return {
    ...actual,
    useAdStudio: (
      initialState?: Partial<AdStudioState>,
      options?: any
    ) => actual.useAdStudio(mockInitialHookStateOverride ?? initialState, options)
  }
})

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

describe("Phase 5.5 Step 8C.3A — Navigation Blocker Ownership & Recovery Actions", () => {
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

  const validConfig = {
    ...initialStudioConfig,
    productName: "Lumina Studio Pro",
    productDescription:
      "Balanced wireless headphones tuned for clean studio focus."
  }

  const validEditableCopy = {
    headline: mockCopy.headline,
    primaryText: mockCopy.primaryText,
    description: mockCopy.description,
    callToAction: mockCopy.callToAction,
    backgroundPrompt: mockCopy.backgroundPrompt
  }

  const sampleBackground: GeneratedBackgroundItem = {
    id: "bg-step8c3a-1",
    providerUsed: "stability",
    modelUsed: "stability-image-ultra",
    promptUsed: mockCopy.backgroundPrompt,
    negativePromptUsed: "",
    formatUsed: "square",
    width: 1080,
    height: 1080,
    aspectRatio: "1:1",
    stabilityAspectRatio: "1:1",
    generatedAt: "2026-12-03T12:00:00Z",
    visual: {
      base64: sampleDataUrl.split(",")[1],
      format: "webp",
      dataUrl: sampleDataUrl,
      aspectRatio: "1:1",
      finishReason: "SUCCESS",
      width: 1024,
      height: 1024
    }
  }

  let originalFetch: typeof global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
    mockInitialHookStateOverride = undefined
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
    mockInitialHookStateOverride = undefined
    global.fetch = originalFetch
  })

  it("attributes Step 3 Continue & Stepper blockers from Step 1 to Step 1 without rendering a Visual Generation Error or letting stale Step 3 field errors steal focus", async () => {
    const { result } = renderHook(() =>
      useAdStudio({
        currentStep: 3,
        config: {
          ...initialStudioConfig,
          productName: "",
          productDescription: ""
        },
        generatedCopy: mockCopy,
        editableCopy: validEditableCopy,
        generatedBackgrounds: [sampleBackground],
        selectedBackgroundId: sampleBackground.id,
        visualGenerationError: "Stale visual error"
      })
    )

    let advanced = true
    act(() => {
      advanced = result.current.handleNextStep()
    })

    expect(advanced).toBe(false)
    expect(result.current.visualGenerationError).toBeNull()
    expect(result.current.visualFieldErrors).toEqual({})
    expect(result.current.navigationError).toBe("Product name is required")
    expect(result.current.navigationBlocker).toEqual({
      owningStep: 1,
      fieldKey: "productName",
      message: "Product name is required",
      source: "navigation"
    })
    expect(result.current.validationErrors.productName).toBe(
      "Product name is required"
    )

    // Integrated Step 3 UI renders top navigation alert with Step 1 recovery action even when a stale visualGenerationError was present
    mockInitialHookStateOverride = {
      currentStep: 3,
      config: {
        ...initialStudioConfig,
        productName: "",
        productDescription: "Valid description text"
      },
      generatedCopy: mockCopy,
      editableCopy: validEditableCopy,
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id,
      visualSeed: "bad-seed",
      visualGenerationError: "Seed must be a non-negative whole integer"
    }

    const studio = render(<AdStudio workspaceId="ws-123" />)
    fireEvent.click(
      studio.getByRole("button", { name: /Advanced Generation Options/i })
    )
    // First trigger a genuine Step 3 visualFieldErrors failure so visualFieldErrors.visualSeed is populated
    await act(async () => {
      fireEvent.click(
        studio.getByRole("button", {
          name: /Regenerate Background/i
        })
      )
    })
    const seedInput = studio.getByLabelText(/Generation Seed/i)
    expect(document.activeElement).toBe(seedInput)
    expect(seedInput.getAttribute("aria-invalid")).toBe("true")

    const continueBtn = studio.getByRole("button", {
      name: /Continue to Composition & Export/i
    })
    continueBtn.focus()
    fireEvent.click(continueBtn)

    expect(studio.queryByText("Visual Generation Error")).toBeNull()
    expect(studio.getByText("Cannot Change Studio Step")).toBeTruthy()
    expect(studio.getByText("Product name is required")).toBeTruthy()
    expect(
      studio.getByLabelText(/Generation Seed/i).getAttribute("aria-invalid")
    ).toBe("false")

    const alertBanner = studio.getByRole("alert")
    expect(document.activeElement).toBe(alertBanner)

    // Stepper Step 4 from Step 3 also surfaces Step 1 ownership cleanly
    const step4StepperBtn = studio.getByRole("button", {
      name: /Step 4: Composition & Export/i
    })
    step4StepperBtn.focus()
    fireEvent.click(step4StepperBtn)
    expect(document.activeElement).toBe(studio.getByRole("alert"))
    expect(studio.queryByText("Visual Generation Error")).toBeNull()

    const recoverBtn = studio.getByRole("button", {
      name: "Go to Step 1 to fix"
    })
    fireEvent.click(recoverBtn)

    expect(
      studio.getByRole("heading", {
        level: 2,
        name: "Step 1: Configuration & Assets"
      })
    ).toBeTruthy()
    expect(document.activeElement).toBe(
      studio.getByRole("heading", {
        level: 2,
        name: "Step 1: Configuration & Assets"
      })
    )
    expect(studio.queryByText("Cannot Change Studio Step")).toBeNull()
    expect(
      (studio.getByLabelText(/Product Name/i) as HTMLInputElement).getAttribute(
        "aria-invalid"
      )
    ).toBe("true")
    studio.unmount()
  })

  it("attributes Step 3 blockers caused by invalid Step 2 copy (after Step 4 edit -> Back) or missing generatedCopy to Step 2 and offers Go to Step 2 to fix", () => {
    mockInitialHookStateOverride = {
      currentStep: 4,
      config: validConfig,
      generatedCopy: mockCopy,
      editableCopy: validEditableCopy,
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    }

    const studio = render(<AdStudio workspaceId="ws-123" />)

    // Clear Headline in Step 4 and return to Step 3 via Back
    fireEvent.change(studio.getByLabelText(/Headline/i), {
      target: { value: "" }
    })
    fireEvent.click(
      studio.getAllByRole("button", { name: /Back to Background Generation/i })[0]
    )

    // Both Continue and Stepper Step 4 surface Step 2 ownership without mislabeling as Visual Generation Error
    const step3Continue = studio.getByRole("button", {
      name: /Continue to Composition & Export/i
    })
    step3Continue.focus()
    fireEvent.click(step3Continue)

    expect(studio.queryByText("Visual Generation Error")).toBeNull()
    expect(studio.getByText("Cannot Change Studio Step")).toBeTruthy()
    expect(studio.getByText("Headline is required")).toBeTruthy()
    expect(document.activeElement).toBe(studio.getByRole("alert"))

    const step4StepperBtn = studio.getByRole("button", {
      name: /Step 4: Composition & Export/i
    })
    step4StepperBtn.focus()
    fireEvent.click(step4StepperBtn)
    expect(studio.queryByText("Visual Generation Error")).toBeNull()
    expect(studio.getByText("Cannot Change Studio Step")).toBeTruthy()
    expect(document.activeElement).toBe(studio.getByRole("alert"))

    const recoverToStep2 = studio.getByRole("button", {
      name: "Go to Step 2 to fix"
    })
    fireEvent.click(recoverToStep2)

    const step2Heading = studio.getByRole("heading", {
      level: 2,
      name: "Step 2: Ad Copy Generation"
    })
    expect(document.activeElement).toBe(step2Heading)
    expect(studio.queryByText("Cannot Change Studio Step")).toBeNull()
    expect(
      (studio.getByLabelText(/Headline/i) as HTMLInputElement).getAttribute(
        "aria-invalid"
      )
    ).toBe("true")
    studio.unmount()

    // Missing generatedCopy on Step 3 also attributes to Step 2 with Go to Step 2 to fix
    mockInitialHookStateOverride = {
      currentStep: 3,
      config: validConfig,
      generatedCopy: null,
      editableCopy: validEditableCopy,
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    }
    const studioNoCopy = render(<AdStudio workspaceId="ws-123" />)
    fireEvent.click(
      studioNoCopy.getByRole("button", {
        name: /Continue to Composition & Export/i
      })
    )
    expect(studioNoCopy.queryByText("Visual Generation Error")).toBeNull()
    expect(studioNoCopy.getByText("Cannot Change Studio Step")).toBeTruthy()
    expect(
      studioNoCopy.getByRole("button", { name: "Go to Step 2 to fix" })
    ).toBeTruthy()
    studioNoCopy.unmount()
  })

  it("handles Step 4 navigation blocked by Step 1 and Step 4 AI rewrite blocked by Step 1 prerequisites without losing focus", async () => {
    const fetchSpy = jest.fn()
    global.fetch = fetchSpy as any

    // 1. Step 4 navigation to Step 2/3 blocked by invalid Step 1
    mockInitialHookStateOverride = {
      currentStep: 4,
      config: {
        ...validConfig,
        productName: ""
      },
      generatedCopy: mockCopy,
      editableCopy: validEditableCopy,
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    }

    const studioNav = render(<AdStudio workspaceId="ws-123" />)
    const step3StepperBtn = studioNav.getByRole("button", {
      name: /Step 3: Background Generation/i
    })
    step3StepperBtn.focus()
    fireEvent.click(step3StepperBtn)

    expect(studioNav.getByText("Cannot Change Studio Step")).toBeTruthy()
    expect(studioNav.getByText("Product name is required")).toBeTruthy()
    expect(document.activeElement).toBe(studioNav.getByRole("alert"))
    expect(
      studioNav.getByTestId("ad-studio-step-announcement").textContent
    ).toBe("Step 4 validation error: Product name is required")

    fireEvent.click(
      studioNav.getByRole("button", { name: "Go to Step 1 to fix" })
    )
    expect(
      studioNav.getByRole("heading", {
        level: 2,
        name: "Step 1: Configuration & Assets"
      })
    ).toBeTruthy()
    studioNav.unmount()

    // 2. Step 4 AI Rewrite Active Copy blocked by Step 1 prerequisite
    const studioRewrite = render(<AdStudio workspaceId="ws-123" />)
    const rewriteBtn = studioRewrite.getByRole("button", {
      name: /AI Rewrite Active Copy/i
    })
    rewriteBtn.focus()

    await act(async () => {
      fireEvent.click(rewriteBtn)
    })

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(studioRewrite.getByText("Cannot Generate Ad Copy")).toBeTruthy()
    expect(
      studioRewrite.getByText(
        "Complete required Step 1 configuration before generating ad copy: Product name is required"
      )
    ).toBeTruthy()
    expect(document.activeElement).toBe(studioRewrite.getByRole("alert"))
    expect(
      studioRewrite.getByTestId("ad-studio-step-announcement").textContent
    ).toBe(
      "Step 4 validation error: Complete required Step 1 configuration before generating ad copy: Product name is required"
    )
    fireEvent.click(
      studioRewrite.getByRole("button", { name: "Go to Step 1 to fix" })
    )
    expect(
      studioRewrite.getByRole("heading", {
        level: 2,
        name: "Step 1: Configuration & Assets"
      })
    ).toBeTruthy()
    studioRewrite.unmount()
  })

  it("handles Step 4 -> Stepper Step 3 blocked by invalid Step 4 copy without rendering a duplicate AI Copy Rewrite Notice inside AdVariationManager", async () => {
    mockInitialHookStateOverride = {
      currentStep: 4,
      config: validConfig,
      generatedCopy: mockCopy,
      editableCopy: validEditableCopy,
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    }

    const studio = render(<AdStudio workspaceId="ws-123" />)

    fireEvent.change(studio.getByLabelText(/Headline/i), {
      target: { value: "" }
    })

    const step3Btn = studio.getByRole("button", {
      name: /Step 3: Background Generation/i
    })
    step3Btn.focus()
    fireEvent.click(step3Btn)

    expect(studio.getByText("Cannot Change Studio Step")).toBeTruthy()
    expect(studio.getByText("Headline is required")).toBeTruthy()
    expect(studio.queryByText("AI Copy Rewrite Notice")).toBeNull()
    expect(document.activeElement).toBe(studio.getByRole("alert"))

    const recoverBtn = studio.getByRole("button", {
      name: "Go to Step 2 to fix"
    })
    fireEvent.click(recoverBtn)

    expect(
      studio.getByRole("heading", {
        level: 2,
        name: "Step 2: Ad Copy Generation"
      })
    ).toBeTruthy()
    expect(studio.queryByText("AI Copy Rewrite Notice")).toBeNull()
    studio.unmount()

    // Genuine Step 4 AI rewrite API error still renders AI Copy Rewrite Notice inside AdVariationManager
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: async () => ({
        success: false,
        code: "UPSTREAM_SERVICE_UNAVAILABLE",
        message: "Cloudflare AI temporarily unavailable."
      })
    }) as any

    const studioApiErr = render(<AdStudio workspaceId="ws-123" />)
    await act(async () => {
      fireEvent.click(
        studioApiErr.getByRole("button", { name: /AI Rewrite Active Copy/i })
      )
    })

    expect(studioApiErr.getByText("AI Copy Rewrite Notice")).toBeTruthy()
    expect(
      studioApiErr.getByText("Cloudflare AI temporarily unavailable.")
    ).toBeTruthy()
    expect(studioApiErr.queryByText("Cannot Change Studio Step")).toBeNull()
    studioApiErr.unmount()
  })

  it("attributes shared backgroundPrompt ownership to Step 3 on Step 3 and Step 2 outside Step 3", () => {
    // 1. Outside Step 3 (Step 1 clicking Stepper Step 4 with invalid shared backgroundPrompt) -> owned by Step 2
    mockInitialHookStateOverride = {
      currentStep: 1,
      config: validConfig,
      generatedCopy: mockCopy,
      editableCopy: {
        ...validEditableCopy,
        backgroundPrompt: "Short"
      },
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    }

    const studioFromStep1 = render(<AdStudio workspaceId="ws-123" />)
    fireEvent.click(
      studioFromStep1.getByRole("button", {
        name: /Step 4: Composition & Export/i
      })
    )

    expect(studioFromStep1.getByText("Cannot Change Studio Step")).toBeTruthy()
    expect(
      studioFromStep1.getByText(
        "Background prompt must be at least 10 characters"
      )
    ).toBeTruthy()
    const goToStep2Btn = studioFromStep1.getByRole("button", {
      name: "Go to Step 2 to fix"
    })
    fireEvent.click(goToStep2Btn)

    // Navigates cleanly to Step 2 (not rejected by goToStep(3))
    expect(
      studioFromStep1.getByRole("heading", {
        level: 2,
        name: "Step 2: Ad Copy Generation"
      })
    ).toBeTruthy()
    expect(
      (
        studioFromStep1.getByLabelText(
          /AI Background Prompt/i
        ) as HTMLTextAreaElement
      ).getAttribute("aria-invalid")
    ).toBe("true")
    studioFromStep1.unmount()

    // 2. On Step 3, invalid backgroundPrompt is owned by Step 3 (no recovery button shown; Step 3 input focused)
    mockInitialHookStateOverride = {
      currentStep: 3,
      config: validConfig,
      generatedCopy: mockCopy,
      editableCopy: {
        ...validEditableCopy,
        backgroundPrompt: "Short"
      },
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id,
      staleVisualAcknowledged: true
    }

    const studioOnStep3 = render(<AdStudio workspaceId="ws-123" />)
    const bgPromptInput = studioOnStep3.getByLabelText(
      /Background Generation Prompt/i
    ) as HTMLTextAreaElement
    const step3Continue = studioOnStep3.getByRole("button", {
      name: /Continue to Composition & Export/i
    })
    step3Continue.focus()
    fireEvent.click(step3Continue)

    expect(document.activeElement).toBe(bgPromptInput)
    expect(bgPromptInput.getAttribute("aria-invalid")).toBe("true")
    expect(studioOnStep3.queryByRole("button", { name: /Go to Step/i })).toBeNull()
    studioOnStep3.unmount()
  })

  it("shows Step 3 recovery from Step 1 / Step 2 when Step 3 owns the blocker, never renders a recovery button for active-step blockers or stale blockers, and keeps Dismiss intact", () => {
    // Active Step 1 blocker -> no "Go to Step 1 to fix" button
    mockInitialHookStateOverride = {
      currentStep: 1,
      config: { ...initialStudioConfig, productName: "", productDescription: "" }
    }
    const step1Studio = render(<AdStudio workspaceId="ws-123" />)
    fireEvent.click(
      step1Studio.getByRole("button", { name: /Continue to Copy Generation/i })
    )
    expect(step1Studio.getByText("Cannot Change Studio Step")).toBeTruthy()
    expect(step1Studio.queryByRole("button", { name: /Go to Step/i })).toBeNull()
    fireEvent.click(
      step1Studio.getByRole("button", { name: "Dismiss navigation error" })
    )
    expect(step1Studio.queryByText("Cannot Change Studio Step")).toBeNull()
    step1Studio.unmount()

    // Stale/mismatched navigationBlocker does NOT render a false recovery CTA
    mockInitialHookStateOverride = {
      currentStep: 2,
      config: validConfig,
      navigationError: "Actual current error message",
      navigationBlocker: {
        owningStep: 1,
        message: "Different stale blocker message",
        source: "navigation"
      }
    }
    const staleBlockerStudio = render(<AdStudio workspaceId="ws-123" />)
    expect(staleBlockerStudio.getByText("Cannot Change Studio Step")).toBeTruthy()
    expect(
      staleBlockerStudio.queryByRole("button", { name: /Go to Step/i })
    ).toBeNull()
    staleBlockerStudio.unmount()

    // Step 2 -> Stepper Step 4 blocked by Step 3 invalid seed -> shows "Go to Step 3 to fix" even if stale copyFieldErrors were present
    mockInitialHookStateOverride = {
      currentStep: 2,
      config: validConfig,
      generatedCopy: mockCopy,
      editableCopy: validEditableCopy,
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id,
      visualSeed: "bad-seed",
      copyFieldErrors: { headline: "Stale copy error" }
    }
    const step2ToStep4Studio = render(<AdStudio workspaceId="ws-123" />)
    const step4Btn = step2ToStep4Studio.getByRole("button", {
      name: /Step 4: Composition & Export/i
    })
    step4Btn.focus()
    fireEvent.click(step4Btn)

    expect(document.activeElement).toBe(step2ToStep4Studio.getByRole("alert"))
    expect(
      step2ToStep4Studio.getByText("Seed must be a non-negative whole integer")
    ).toBeTruthy()

    const recoverStep3Btn = step2ToStep4Studio.getByRole("button", {
      name: "Go to Step 3 to fix"
    })
    fireEvent.click(recoverStep3Btn)

    expect(
      step2ToStep4Studio.getByRole("heading", {
        level: 2,
        name: "Step 3: Background Generation"
      })
    ).toBeTruthy()
    expect(
      step2ToStep4Studio.queryByText("Cannot Change Studio Step")
    ).toBeNull()
    step2ToStep4Studio.unmount()
  })

  it("ensures Step 3 Continue assigns Step 2 backgroundPrompt errors to Step 3 with populated visualFieldErrors while keeping non-prompt Step 2 fields and Stepper behavior consistent", () => {
    // 1. Shared Step 2 blocker resolver assigns Step 3 when currentStep === 3 and backgroundPrompt is the failing field
    expect(
      resolveStep2ValidationBlocker(3, {
        backgroundPrompt: "Background prompt must be at least 10 characters"
      })
    ).toEqual({
      blocker: {
        owningStep: 3,
        fieldKey: "backgroundPrompt",
        message: "Background prompt must be at least 10 characters",
        source: "navigation"
      },
      isStep3BackgroundPrompt: true
    })

    // Non-prompt Step 2 error on Step 3 retains Step 2 ownership
    expect(
      resolveStep2ValidationBlocker(3, {
        primaryText: "Primary text must be at least 10 characters",
        backgroundPrompt: "Background prompt must be at least 10 characters"
      })
    ).toEqual({
      blocker: {
        owningStep: 2,
        fieldKey: "primaryText",
        message: "Primary text must be at least 10 characters",
        source: "navigation"
      },
      isStep3BackgroundPrompt: false
    })

    // Outside Step 3, shared backgroundPrompt error attributes to Step 2
    expect(
      resolveStep2ValidationBlocker(1, {
        backgroundPrompt: "Background prompt is required"
      })
    ).toEqual({
      blocker: {
        owningStep: 2,
        fieldKey: "backgroundPrompt",
        message: "Background prompt is required",
        source: "navigation"
      },
      isStep3BackgroundPrompt: false
    })

    // 2. Step 3 Continue with invalid backgroundPrompt populates Step 3 visualFieldErrors and keeps Step 3 ownership (no Go to Step 2 CTA)
    const { result: step3PromptHook } = renderHook(() =>
      useAdStudio({
        currentStep: 3,
        config: validConfig,
        generatedCopy: mockCopy,
        editableCopy: {
          ...validEditableCopy,
          backgroundPrompt: "Too short"
        },
        generatedBackgrounds: [sampleBackground],
        selectedBackgroundId: sampleBackground.id,
        staleVisualAcknowledged: true
      })
    )

    let moved = true
    act(() => {
      moved = step3PromptHook.current.handleNextStep()
    })
    expect(moved).toBe(false)
    expect(step3PromptHook.current.visualFieldErrors.backgroundPrompt).toBe(
      "Background prompt must be at least 10 characters"
    )
    expect(step3PromptHook.current.visualGenerationError).toBe(
      "Background prompt must be at least 10 characters"
    )
    expect(step3PromptHook.current.navigationBlocker).toEqual({
      owningStep: 3,
      fieldKey: "backgroundPrompt",
      message: "Background prompt must be at least 10 characters",
      source: "navigation"
    })

    // 3. Step 3 Continue with another Step 2 field error (primaryText) still assigns Step 2 ownership without polluting visualFieldErrors
    const { result: step3CopyHook } = renderHook(() =>
      useAdStudio({
        currentStep: 3,
        config: validConfig,
        generatedCopy: mockCopy,
        editableCopy: {
          ...validEditableCopy,
          primaryText: "Too short"
        },
        generatedBackgrounds: [sampleBackground],
        selectedBackgroundId: sampleBackground.id
      })
    )

    act(() => {
      moved = step3CopyHook.current.handleNextStep()
    })
    expect(moved).toBe(false)
    expect(step3CopyHook.current.copyFieldErrors.primaryText).toBe(
      "Primary text must be at least 10 characters"
    )
    expect(step3CopyHook.current.visualFieldErrors).toEqual({})
    expect(step3CopyHook.current.visualGenerationError).toBeNull()
    expect(step3CopyHook.current.navigationBlocker).toEqual({
      owningStep: 2,
      fieldKey: "primaryText",
      message: "Primary text must be at least 10 characters",
      source: "navigation"
    })

    // Integrated Step 3 UI shows Go to Step 2 for primaryText error
    mockInitialHookStateOverride = {
      currentStep: 3,
      config: validConfig,
      generatedCopy: mockCopy,
      editableCopy: {
        ...validEditableCopy,
        primaryText: "Too short"
      },
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    }
    const studioStep3CopyErr = render(<AdStudio workspaceId="ws-123" />)
    fireEvent.click(
      studioStep3CopyErr.getByRole("button", {
        name: /Continue to Composition & Export/i
      })
    )
    expect(
      studioStep3CopyErr.getByRole("button", { name: "Go to Step 2 to fix" })
    ).toBeTruthy()
    expect(studioStep3CopyErr.queryByText("Visual Generation Error")).toBeNull()
    studioStep3CopyErr.unmount()
    mockInitialHookStateOverride = undefined

    // 4. Existing Stepper navigation ownership remains unchanged:
    // goToStep(3) from Step 1 with invalid backgroundPrompt attributes to Step 2 while still populating visualFieldErrors
    const { result: stepperFromStep1 } = renderHook(() =>
      useAdStudio({
        currentStep: 1,
        config: validConfig,
        generatedCopy: mockCopy,
        editableCopy: {
          ...validEditableCopy,
          backgroundPrompt: "Short"
        }
      })
    )
    act(() => {
      moved = stepperFromStep1.current.goToStep(3)
    })
    expect(moved).toBe(false)
    expect(stepperFromStep1.current.copyFieldErrors.backgroundPrompt).toBe(
      "Background prompt must be at least 10 characters"
    )
    expect(stepperFromStep1.current.visualFieldErrors.backgroundPrompt).toBe(
      "Background prompt must be at least 10 characters"
    )
    expect(stepperFromStep1.current.navigationBlocker).toEqual({
      owningStep: 2,
      fieldKey: "backgroundPrompt",
      message: "Background prompt must be at least 10 characters",
      source: "navigation"
    })

    // goToStep(4) from Step 3 with invalid backgroundPrompt retains Step 3 ownership
    const { result: stepperFromStep3 } = renderHook(() =>
      useAdStudio({
        currentStep: 3,
        config: validConfig,
        generatedCopy: mockCopy,
        editableCopy: {
          ...validEditableCopy,
          backgroundPrompt: "Short"
        },
        generatedBackgrounds: [sampleBackground],
        selectedBackgroundId: sampleBackground.id
      })
    )
    act(() => {
      moved = stepperFromStep3.current.goToStep(4)
    })
    expect(moved).toBe(false)
    expect(stepperFromStep3.current.visualFieldErrors.backgroundPrompt).toBe(
      "Background prompt must be at least 10 characters"
    )
    expect(stepperFromStep3.current.navigationBlocker).toEqual({
      owningStep: 3,
      fieldKey: "backgroundPrompt",
      message: "Background prompt must be at least 10 characters",
      source: "navigation"
    })
  })
})
