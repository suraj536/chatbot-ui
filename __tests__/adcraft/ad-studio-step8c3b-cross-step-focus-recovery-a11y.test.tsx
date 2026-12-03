import React from "react"
import { fireEvent, render } from "@testing-library/react"
import { AdStudio } from "@/components/adcraft/ad-studio"
import {
  AdStudioState,
  GeneratedBackgroundItem,
  NavigationBlocker,
  initialStudioConfig
} from "@/lib/adcraft/use-ad-studio"
import { GeneratedAdCopy } from "@/types/adcraft"

let mockInitialHookStateOverride: Partial<AdStudioState> | undefined
let mockHookReturnOverride:
  | ((hookResult: any) => any)
  | undefined

jest.mock("../../lib/adcraft/use-ad-studio", () => {
  const actual = jest.requireActual("../../lib/adcraft/use-ad-studio")
  return {
    ...actual,
    useAdStudio: (
      initialState?: Partial<AdStudioState>,
      options?: any
    ) => {
      const result = actual.useAdStudio(
        mockInitialHookStateOverride ?? initialState,
        options
      )
      return mockHookReturnOverride ? mockHookReturnOverride(result) : result
    }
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

describe("Phase 5.5 Step 8C.3B — Cross-Step Focus Recovery", () => {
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
    id: "bg-step8c3b-1",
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

  beforeEach(() => {
    jest.clearAllMocks()
    mockInitialHookStateOverride = undefined
    mockHookReturnOverride = undefined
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
    mockHookReturnOverride = undefined
  })

  it("recovers to Step 1 and focuses an invalid main field without Step 8A heading focus overriding it", () => {
    mockInitialHookStateOverride = {
      currentStep: 2,
      config: {
        ...validConfig,
        productDescription: "Tiny"
      },
      generatedCopy: mockCopy,
      editableCopy: validEditableCopy
    }

    const studio = render(<AdStudio workspaceId="ws-123" />)

    fireEvent.click(
      studio.getByRole("button", {
        name: /Continue to Background Generation/i
      })
    )

    const recoveryBtn = studio.getByRole("button", {
      name: "Go to Step 1 to fix"
    })
    const focusSpy = jest.spyOn(HTMLElement.prototype, "focus")
    try {
      fireEvent.click(recoveryBtn)

      const step1Heading = studio.getByRole("heading", {
        level: 2,
        name: /Step 1: Configuration & Assets/i
      })
      const productDescInput = studio.getByLabelText(/Product Description/i)

      expect(document.activeElement).toBe(productDescInput)
      expect(
        studio.getByTestId("ad-studio-step-announcement").textContent
      ).toContain(
        "Step 1 of 4: Configuration & Assets. Product description must be at least 5 characters"
      )
      expect(
        studio.queryByRole("button", { name: "Go to Step 1 to fix" })
      ).toBeNull()

      const focusedElements = focusSpy.mock.contexts
      expect(focusedElements).not.toContain(step1Heading)
      expect(
        focusedElements.filter(el => el === productDescInput)
      ).toHaveLength(1)
    } finally {
      focusSpy.mockRestore()
    }
  })

  it("recovers to Step 1, auto-expands Commercial Details, and focuses the exact invalid Step 1 commercial field", () => {
    mockInitialHookStateOverride = {
      currentStep: 3,
      config: {
        ...validConfig,
        productDescription: "Valid product description text",
        targetAudience: "x".repeat(301)
      },
      generatedCopy: mockCopy,
      editableCopy: validEditableCopy,
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    }

    const studio = render(<AdStudio workspaceId="ws-123" />)

    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Composition & Export/i })
    )

    const recoveryBtn = studio.getByRole("button", {
      name: "Go to Step 1 to fix"
    })
    const focusSpy = jest.spyOn(HTMLElement.prototype, "focus")
    try {
      fireEvent.click(recoveryBtn)

      const step1Heading = studio.getByRole("heading", {
        level: 2,
        name: /Step 1: Configuration & Assets/i
      })
      const audienceInput = studio.getByLabelText(/Target Audience/i)

      expect(document.activeElement).toBe(audienceInput)
      expect(audienceInput.getAttribute("aria-invalid")).toBe("true")
      expect(focusSpy.mock.contexts).not.toContain(step1Heading)
    } finally {
      focusSpy.mockRestore()
    }
  })

  it("recovers to Step 2 and focuses the exact invalid Step 2 copy field", () => {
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

    const studio = render(<AdStudio workspaceId="ws-123" />)

    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Composition & Export/i })
    )

    const recoveryBtn = studio.getByRole("button", {
      name: "Go to Step 2 to fix"
    })
    const focusSpy = jest.spyOn(HTMLElement.prototype, "focus")
    try {
      fireEvent.click(recoveryBtn)

      const step2Heading = studio.getByRole("heading", {
        level: 2,
        name: /Step 2: Ad Copy Generation/i
      })
      const primaryTextInput = document.getElementById("copy-primaryText")

      expect(primaryTextInput).not.toBeNull()
      expect(document.activeElement).toBe(primaryTextInput)
      expect(primaryTextInput?.getAttribute("aria-invalid")).toBe("true")
      expect(
        studio.getByTestId("ad-studio-step-announcement").textContent
      ).toContain(
        "Step 2 of 4: Ad Copy Generation. Primary text must be at least 10 characters"
      )
      expect(focusSpy.mock.contexts).not.toContain(step2Heading)
    } finally {
      focusSpy.mockRestore()
    }
  })

  it("recovers to Step 3 and focuses the exact invalid Step 3 field including expanded advanced fields", () => {
    mockInitialHookStateOverride = {
      currentStep: 2,
      config: validConfig,
      generatedCopy: mockCopy,
      editableCopy: validEditableCopy,
      visualSeed: "bad-seed",
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    }

    const studio = render(<AdStudio workspaceId="ws-123" />)

    fireEvent.click(
      studio.getByRole("button", { name: /Step 4: Composition & Export/i })
    )

    const recoveryBtn = studio.getByRole("button", {
      name: "Go to Step 3 to fix"
    })
    const focusSpy = jest.spyOn(HTMLElement.prototype, "focus")
    try {
      fireEvent.click(recoveryBtn)

      const step3Heading = studio.getByRole("heading", {
        level: 2,
        name: /Step 3: Background Generation/i
      })
      const seedInput = studio.getByLabelText(/Generation Seed/i)

      expect(document.activeElement).toBe(seedInput)
      expect(seedInput.getAttribute("aria-invalid")).toBe("true")
      expect(
        studio.getByTestId("ad-studio-step-announcement").textContent
      ).toContain(
        "Step 3 of 4: Background Generation. Seed must be a non-negative whole integer"
      )
      expect(focusSpy.mock.contexts).not.toContain(step3Heading)
    } finally {
      focusSpy.mockRestore()
    }
  })

  it("routes shared backgroundPrompt recovery based on navigationBlocker.owningStep (#copy-backgroundPrompt vs #visual-bg-prompt)", () => {
    // 1. owningStep: 2 -> Step 4 clicking Step 3 focuses #copy-backgroundPrompt after recovery to Step 2
    mockInitialHookStateOverride = {
      currentStep: 4,
      config: validConfig,
      generatedCopy: mockCopy,
      editableCopy: {
        ...validEditableCopy,
        backgroundPrompt: "Short"
      },
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    }

    const step2PromptStudio = render(<AdStudio workspaceId="ws-123" />)
    fireEvent.click(
      step2PromptStudio.getByRole("button", {
        name: /Step 3: Background Generation/i
      })
    )
    fireEvent.click(
      step2PromptStudio.getByRole("button", { name: "Go to Step 2 to fix" })
    )
    expect(document.activeElement).toBe(
      document.getElementById("copy-backgroundPrompt")
    )
    step2PromptStudio.unmount()

    // 2. owningStep: 3 -> recovery navigates to Step 3 and focuses #visual-bg-prompt
    mockInitialHookStateOverride = {
      currentStep: 2,
      config: validConfig,
      generatedCopy: mockCopy,
      editableCopy: validEditableCopy,
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    }
    const step3OwnedPromptBlocker: NavigationBlocker = {
      owningStep: 3,
      fieldKey: "backgroundPrompt",
      message: "Background prompt must be at least 10 characters",
      source: "navigation"
    }
    mockHookReturnOverride = result =>
      result.currentStep === 2
        ? {
            ...result,
            navigationError: step3OwnedPromptBlocker.message,
            navigationBlocker: step3OwnedPromptBlocker,
            visualFieldErrors: {
              backgroundPrompt: step3OwnedPromptBlocker.message
            },
            visualGenerationError: step3OwnedPromptBlocker.message
          }
        : {
            ...result,
            visualFieldErrors: {
              backgroundPrompt: step3OwnedPromptBlocker.message
            },
            visualGenerationError: step3OwnedPromptBlocker.message
          }

    const step3PromptStudio = render(<AdStudio workspaceId="ws-123" />)
    fireEvent.click(
      step3PromptStudio.getByRole("button", { name: "Go to Step 3 to fix" })
    )
    expect(document.activeElement).toBe(
      document.getElementById("visual-bg-prompt")
    )
  })

  it("keeps the recovery button keyboard-accessible and supports repeated cross-step recovery without stale state", () => {
    mockInitialHookStateOverride = {
      currentStep: 3,
      config: {
        ...validConfig,
        productName: ""
      },
      generatedCopy: mockCopy,
      editableCopy: {
        ...validEditableCopy,
        headline: ""
      },
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    }

    const studio = render(<AdStudio workspaceId="ws-123" />)

    // Recovery #1: Step 3 Continue fails Step 1 -> Go to Step 1 to fix
    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Composition & Export/i })
    )
    const recoverStep1Btn = studio.getByRole("button", {
      name: "Go to Step 1 to fix"
    }) as HTMLButtonElement
    expect(recoverStep1Btn.tagName).toBe("BUTTON")
    expect(recoverStep1Btn.type).toBe("button")
    expect(recoverStep1Btn.tabIndex).toBeGreaterThanOrEqual(0)

    recoverStep1Btn.focus()
    expect(document.activeElement).toBe(recoverStep1Btn)
    fireEvent.click(recoverStep1Btn)
    expect(document.activeElement).toBe(document.getElementById("productName"))

    // Fix Step 1 productName -> normal Continue to Step 2 focuses Step 2 heading (no stale Step 1 recovery)
    fireEvent.change(studio.getByLabelText(/Product Name/i), {
      target: { value: "Lumina Studio Pro" }
    })
    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Copy Generation/i })
    )
    expect(document.activeElement).toBe(
      studio.getByRole("heading", {
        level: 2,
        name: /Step 2: Ad Copy Generation/i
      })
    )

    // Trigger Step 3 block from Step 1 -> Go to Step 2 to fix (#copy-headline)
    fireEvent.click(
      studio.getByRole("button", { name: /Step 1: Configuration/i })
    )
    fireEvent.click(
      studio.getByRole("button", { name: /Step 3: Background Generation/i })
    )
    const recoverStep2Btn = studio.getByRole("button", {
      name: "Go to Step 2 to fix"
    })
    fireEvent.click(recoverStep2Btn)
    expect(document.activeElement).toBe(document.getElementById("copy-headline"))

    // Fix headline and leave description invalid -> manual Continue uses normal Step 8C.1 focus ordering
    fireEvent.change(document.getElementById("copy-headline")!, {
      target: { value: "Valid Headline" }
    })
    fireEvent.change(document.getElementById("copy-description")!, {
      target: { value: "" }
    })
    fireEvent.click(
      studio.getByRole("button", {
        name: /Continue to Background Generation/i
      })
    )
    expect(document.activeElement).toBe(
      document.getElementById("copy-description")
    )
  })

  it("falls back safely to the step error banner or step heading when fieldKey is absent or unfocusable", () => {
    // 1. Absent fieldKey on Step 2 (!generatedCopy) -> focuses Step 2 error banner
    mockInitialHookStateOverride = {
      currentStep: 1,
      config: validConfig,
      generatedCopy: null
    }
    const noCopyBlocker: NavigationBlocker = {
      owningStep: 2,
      message: "Please generate ad copy before proceeding.",
      source: "navigation"
    }
    mockHookReturnOverride = result =>
      result.currentStep === 1
        ? {
            ...result,
            navigationError: noCopyBlocker.message,
            navigationBlocker: noCopyBlocker,
            copyGenerationError: noCopyBlocker.message
          }
        : {
            ...result,
            copyGenerationError: noCopyBlocker.message
          }

    const noCopyStudio = render(<AdStudio workspaceId="ws-123" />)
    fireEvent.click(
      noCopyStudio.getByRole("button", { name: "Go to Step 2 to fix" })
    )
    const copyAlertBanner = noCopyStudio
      .getByText("Copy Generation Error")
      .closest('[role="alert"]')
    expect(copyAlertBanner).not.toBeNull()
    expect(document.activeElement).toBe(copyAlertBanner)
    noCopyStudio.unmount()

    // 2. Absent fieldKey on Step 3 (stale visual prompt blocking Step 4) -> focuses Step 3 error banner
    mockInitialHookStateOverride = {
      currentStep: 2,
      config: validConfig,
      generatedCopy: mockCopy,
      editableCopy: {
        ...validEditableCopy,
        backgroundPrompt: "Updated stone studio lighting with soft warm rim light"
      },
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    }
    mockHookReturnOverride = undefined

    const staleBgStudio = render(<AdStudio workspaceId="ws-123" />)
    fireEvent.click(
      staleBgStudio.getByRole("button", {
        name: /Step 4: Composition & Export/i
      })
    )
    fireEvent.click(
      staleBgStudio.getByRole("button", { name: "Go to Step 3 to fix" })
    )
    const visualAlertBanner = staleBgStudio
      .getByText("Visual Generation Error")
      .closest('[role="alert"]')
    expect(visualAlertBanner).not.toBeNull()
    expect(document.activeElement).toBe(visualAlertBanner)
    staleBgStudio.unmount()

    // 3. Unfocusable fieldKey on Step 3 (visualSeed requested on Cloudflare model without advanced inputs) -> error banner fallback
    mockInitialHookStateOverride = {
      currentStep: 2,
      config: validConfig,
      generatedCopy: mockCopy,
      editableCopy: validEditableCopy,
      visualProvider: "cloudflare",
      visualModel: "@cf/black-forest-labs/flux-2-klein-9b",
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    }
    const cloudflareSeedBlocker: NavigationBlocker = {
      owningStep: 3,
      fieldKey: "visualSeed",
      message: "Invalid visual configuration",
      source: "navigation"
    }
    mockHookReturnOverride = result =>
      result.currentStep === 2
        ? {
            ...result,
            navigationError: cloudflareSeedBlocker.message,
            navigationBlocker: cloudflareSeedBlocker
          }
        : {
            ...result,
            visualFieldErrors: { visualSeed: "Invalid visual configuration" },
            visualGenerationError: "Invalid visual configuration"
          }

    const cfStudio = render(<AdStudio workspaceId="ws-123" />)
    fireEvent.click(
      cfStudio.getByRole("button", { name: "Go to Step 3 to fix" })
    )
    expect(document.getElementById("visual-seed-input")).toBeNull()
    const cfVisualBanner = cfStudio
      .getByText("Visual Generation Error")
      .closest('[role="alert"]')
    expect(document.activeElement).toBe(cfVisualBanner)
    cfStudio.unmount()

    // 4. Unfocusable/nonexistent fieldKey on Step 1 (no step error banner) -> focuses Step 1 heading
    mockInitialHookStateOverride = {
      currentStep: 2,
      config: validConfig,
      generatedCopy: mockCopy,
      editableCopy: validEditableCopy
    }
    const unknownStep1Blocker: NavigationBlocker = {
      owningStep: 1,
      fieldKey: "nonexistentField",
      message: "Check configuration step",
      source: "navigation"
    }
    mockHookReturnOverride = result =>
      result.currentStep === 2
        ? {
            ...result,
            navigationError: unknownStep1Blocker.message,
            navigationBlocker: unknownStep1Blocker
          }
        : result

    const step1FallbackStudio = render(<AdStudio workspaceId="ws-123" />)
    fireEvent.click(
      step1FallbackStudio.getByRole("button", { name: "Go to Step 1 to fix" })
    )
    expect(document.activeElement).toBe(
      step1FallbackStudio.getByRole("heading", {
        level: 2,
        name: /Step 1: Configuration & Assets/i
      })
    )
  })

  it("clears pending recovery when dismissing the alert and preserves normal Step 8A heading focus", () => {
    mockInitialHookStateOverride = {
      currentStep: 2,
      config: {
        ...validConfig,
        productName: ""
      },
      generatedCopy: mockCopy,
      editableCopy: validEditableCopy
    }

    const studio = render(<AdStudio workspaceId="ws-123" />)

    fireEvent.click(
      studio.getByRole("button", {
        name: /Continue to Background Generation/i
      })
    )
    expect(
      studio.getByRole("button", { name: "Go to Step 1 to fix" })
    ).toBeTruthy()

    fireEvent.click(
      studio.getByRole("button", { name: /Dismiss navigation error/i })
    )
    fireEvent.click(
      studio.getByRole("button", { name: /Step 1: Configuration & Assets/i })
    )

    expect(document.activeElement).toBe(
      studio.getByRole("heading", {
        level: 2,
        name: /Step 1: Configuration & Assets/i
      })
    )
  })

  it("preserves existing same-step validation focus (including Step 1 & Step 3 accordions) and normal Step 8A navigation focus", () => {
    // 1. Same-step Step 1 Continue with invalid commercial field expands Commercial Details and focuses #targetAudience
    mockInitialHookStateOverride = {
      currentStep: 1,
      config: {
        ...validConfig,
        targetAudience: "y".repeat(301)
      }
    }

    const step1Studio = render(<AdStudio workspaceId="ws-123" />)
    fireEvent.click(
      step1Studio.getByRole("button", { name: /Continue to Copy Generation/i })
    )
    expect(document.activeElement).toBe(
      step1Studio.getByLabelText(/Target Audience/i)
    )
    step1Studio.unmount()

    // 2. Normal Step 1 -> Step 2 transition focuses Step 2 heading, and Step 3 Continue with invalid negativePrompt expands advanced controls and focuses #visual-negative-prompt
    mockInitialHookStateOverride = {
      currentStep: 1,
      config: validConfig,
      generatedCopy: mockCopy,
      editableCopy: validEditableCopy,
      negativePrompt: "z".repeat(501),
      generatedBackgrounds: [sampleBackground],
      selectedBackgroundId: sampleBackground.id
    }

    const flowStudio = render(<AdStudio workspaceId="ws-123" />)
    fireEvent.click(
      flowStudio.getByRole("button", { name: /Continue to Copy Generation/i })
    )
    expect(document.activeElement).toBe(
      flowStudio.getByRole("heading", {
        level: 2,
        name: /Step 2: Ad Copy Generation/i
      })
    )

    fireEvent.click(
      flowStudio.getByRole("button", {
        name: /Continue to Background Generation/i
      })
    )
    expect(document.activeElement).toBe(
      flowStudio.getByRole("heading", {
        level: 2,
        name: /Step 3: Background Generation/i
      })
    )

    fireEvent.click(
      flowStudio.getByRole("button", { name: /Continue to Composition & Export/i })
    )
    expect(document.activeElement).toBe(
      document.getElementById("visual-negative-prompt")
    )
  })
})
