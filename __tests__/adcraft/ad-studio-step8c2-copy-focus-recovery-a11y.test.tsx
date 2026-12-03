import React from "react"
import { act, fireEvent, render, renderHook } from "@testing-library/react"
import { AdStudio } from "@/components/adcraft/ad-studio"
import { AdStudioCopyStep } from "@/components/adcraft/ad-studio-copy-step"
import {
  AdStudioState,
  initialStudioConfig,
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

describe("Phase 5.5 Step 8C.2 — Copy-Generation Focus Recovery", () => {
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

  function createDeferredResponse() {
    let resolveFn!: (val: any) => void
    let rejectFn!: (err: any) => void
    const promise = new Promise((resolve, reject) => {
      resolveFn = resolve
      rejectFn = reject
    })
    return { promise, resolve: resolveFn, reject: rejectFn }
  }

  function advanceFromStep1ToStep2(studio: ReturnType<typeof render>) {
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
  }

  function make502Response(message?: string, provider = "cloudflare") {
    return {
      ok: false,
      status: 502,
      headers: new Headers({ "X-Request-Id": "req-step8c2-502" }),
      json: async () => ({
        success: false,
        code: "UPSTREAM_SERVICE_UNAVAILABLE",
        message:
          message ||
          "Cloudflare Workers AI service is temporarily unavailable. Please try again shortly.",
        diagnostics: {
          provider,
          upstreamStatus: 503
        }
      })
    }
  }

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

  it("renders a concise polite loading announcement and recovers focus to Retry on State B API failure without duplicate announcements or scroll jumps", async () => {
    const pending = createDeferredResponse()
    global.fetch = jest.fn().mockReturnValueOnce(pending.promise) as any

    const studio = render(<AdStudio workspaceId="ws-123" />)
    advanceFromStep1ToStep2(studio)

    const announcement = studio.getByTestId("ad-studio-step-announcement")
    const scrollContainer = studio.getByTestId("ad-studio-scroll-container")
    expect(announcement.textContent).toBe("Step 2 of 4: Ad Copy Generation")

    const generateBtn = studio.getByRole("button", {
      name: /Generate Ad Copy with Cloudflare AI/i
    })
    generateBtn.focus()
    scrollContainer.scrollTop = 240

    fireEvent.click(generateBtn)

    // Loading state renders concise role="status" announcement without polluting step announcement
    const loadingStatus = studio.getByTestId("copy-generation-loading-status")
    expect(loadingStatus.getAttribute("role")).toBe("status")
    expect(loadingStatus.getAttribute("aria-live")).toBe("polite")
    expect(loadingStatus.getAttribute("aria-atomic")).toBe("true")
    expect(loadingStatus.textContent).toBe(
      "Generating advertising copy with Cloudflare Workers AI..."
    )
    expect(announcement.textContent).toBe("Step 2 of 4: Ad Copy Generation")

    // Resolve with API failure -> transitions State A -> State B error banner
    await act(async () => {
      pending.resolve(make502Response())
    })

    const errorAlert = studio.getByRole("alert")
    expect(errorAlert.textContent).toContain("Copy Generation Error")
    const retryBtn = studio.getByRole("button", {
      name: /Retry Cloudflare AI/i
    })

    // Focus recovers directly onto interactive Retry control inside alert (avoiding focusing role="alert" directly)
    expect(document.activeElement).toBe(retryBtn)
    expect(errorAlert.contains(document.activeElement)).toBe(true)
    expect(document.activeElement?.getAttribute("role")).not.toBe("alert")
    expect(scrollContainer.scrollTop).toBe(240)
    // Does not falsely emit "Step 2 validation error" in status live region
    expect(announcement.textContent).toBe("Step 2 of 4: Ad Copy Generation")
  })

  it("recovers focus cleanly on loading-to-network-failure and repeated retry failures in State B", async () => {
    const firstPending = createDeferredResponse()
    const secondPending = createDeferredResponse()
    global.fetch = jest
      .fn()
      .mockReturnValueOnce(firstPending.promise)
      .mockReturnValueOnce(secondPending.promise) as any

    const studio = render(<AdStudio workspaceId="ws-123" />)
    advanceFromStep1ToStep2(studio)

    fireEvent.click(
      studio.getByRole("button", {
        name: /Generate Ad Copy with Cloudflare AI/i
      })
    )

    // 1st failure: network error
    await act(async () => {
      firstPending.reject(new Error("Network offline"))
    })

    expect(studio.getByRole("alert").textContent).toContain("Network offline")
    const firstRetryBtn = studio.getByRole("button", {
      name: /Retry Cloudflare AI/i
    })
    expect(document.activeElement).toBe(firstRetryBtn)

    // Retry and fail a 2nd consecutive time -> focus recovers to the newly mounted Retry button again
    fireEvent.click(firstRetryBtn)
    expect(
      studio.getByTestId("copy-generation-loading-status")
    ).toBeTruthy()

    await act(async () => {
      secondPending.reject(new Error("Network offline"))
    })

    const secondRetryBtn = studio.getByRole("button", {
      name: /Retry Cloudflare AI/i
    })
    expect(secondRetryBtn).not.toBe(firstRetryBtn)
    expect(document.activeElement).toBe(secondRetryBtn)
    expect(
      studio.getByTestId("ad-studio-step-announcement").textContent
    ).toBe("Step 2 of 4: Ad Copy Generation")
  })

  it("recovers focus in State C on Regenerate Copy failure and preserves provider/template recovery actions", async () => {
    const regeneratePending = createDeferredResponse()
    const backupSuccessPending = createDeferredResponse()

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
      .mockReturnValueOnce(regeneratePending.promise)
      .mockReturnValueOnce(backupSuccessPending.promise) as any

    const studio = render(<AdStudio workspaceId="ws-123" />)
    advanceFromStep1ToStep2(studio)

    await act(async () => {
      fireEvent.click(
        studio.getByRole("button", {
          name: /Generate Ad Copy with Cloudflare AI/i
        })
      )
    })

    const headlineInput = studio.getByLabelText(/Headline/i) as HTMLInputElement
    expect(headlineInput.value).toBe(mockCopy.headline)

    // Trigger Regenerate Copy in State C
    const regenBtn = studio.getByRole("button", { name: /Regenerate Copy/i })
    regenBtn.focus()
    fireEvent.click(regenBtn)

    expect(
      studio.getByTestId("copy-generation-loading-status")
    ).toBeTruthy()

    await act(async () => {
      regeneratePending.resolve(make502Response())
    })

    // Focus recovers onto Retry control inside Notice alert banner; fields stay valid (not Step 8C.1 field validation)
    const retryBtn = studio.getByRole("button", {
      name: /Retry Cloudflare AI/i
    })
    const geminiBackupBtn = studio.getByRole("button", {
      name: /Use Backup: Google Gemini/i
    })
    const templateFallbackBtn = studio.getByRole("button", {
      name: /Use Template Draft \(Non-AI\)/i
    })
    expect(document.activeElement).toBe(retryBtn)
    expect(geminiBackupBtn).toBeTruthy()
    expect(templateFallbackBtn).toBeTruthy()
    expect(
      (studio.getByLabelText(/Headline/i) as HTMLInputElement).getAttribute(
        "aria-invalid"
      )
    ).toBe("false")

    // Triggering Backup Gemini succeeds and settles without error focus or error banner
    fireEvent.click(geminiBackupBtn)
    expect(
      studio.getByTestId("copy-generation-loading-status").textContent
    ).toBe("Generating advertising copy with Google Gemini...")

    await act(async () => {
      backupSuccessPending.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            copy: { ...mockCopy, headline: "Gemini Regenerated Clarity" },
            metadata: {
              provider: "gemini",
              model: "gemini-2.5-flash",
              source: "ai"
            }
          }
        })
      })
    })

    expect(studio.queryByRole("alert")).toBeNull()
    expect(
      (studio.getByLabelText(/Headline/i) as HTMLInputElement).value
    ).toBe("Gemini Regenerated Clarity")
    expect(document.activeElement).not.toBe(
      studio.queryByRole("button", { name: /Retry/i })
    )

    // Switching to Gemini error also exposes Use Primary: Cloudflare AI + Template fallback
    const geminiErrorStep = render(
      <AdStudioCopyStep
        workspaceId="ws-123"
        config={{ ...initialStudioConfig, productName: "Nova" }}
        copyProvider="gemini"
        generatedCopy={null}
        editableCopy={{
          headline: "",
          primaryText: "",
          description: "",
          callToAction: "",
          backgroundPrompt: ""
        }}
        isGeneratingCopy={false}
        copyGenerationError="Gemini quota exceeded."
        copyGenerationErrorDetails={{
          message: "Gemini quota exceeded.",
          provider: "gemini",
          code: "RATE_LIMITED"
        }}
        isCopyStale={false}
        onCopyFieldChange={jest.fn()}
        onSelectHeadlineAlternative={jest.fn()}
        onSelectCopyAlternative={jest.fn()}
        onGenerateCopy={jest.fn().mockResolvedValue(false)}
        onPrevStep={jest.fn()}
        onNextStep={jest.fn()}
      />
    )
    expect(
      geminiErrorStep.getByRole("button", { name: /Retry Gemini/i })
    ).toBeTruthy()
    expect(
      geminiErrorStep.getByRole("button", {
        name: /Use Primary: Cloudflare AI/i
      })
    ).toBeTruthy()
    expect(
      geminiErrorStep.getByRole("button", {
        name: /Use Template Draft \(Non-AI\)/i
      })
    ).toBeTruthy()
    expect(document.activeElement).not.toBe(
      geminiErrorStep.getByRole("button", { name: /Retry Gemini/i })
    )
  })

  it("supports Deterministic Template fallback and concise template loading status", async () => {
    const templatePending = createDeferredResponse()
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(make502Response())
      .mockReturnValueOnce(templatePending.promise) as any

    const studio = render(<AdStudio workspaceId="ws-123" />)
    advanceFromStep1ToStep2(studio)

    await act(async () => {
      fireEvent.click(
        studio.getByRole("button", {
          name: /Generate Ad Copy with Cloudflare AI/i
        })
      )
    })

    const templateBtn = studio.getByRole("button", {
      name: /Use Template Draft \(Non-AI\)/i
    })
    fireEvent.click(templateBtn)

    expect(
      studio.getByTestId("copy-generation-loading-status").textContent
    ).toBe("Building template advertising copy draft...")

    await act(async () => {
      templatePending.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            copy: mockCopy,
            metadata: {
              provider: "template",
              model: "adcraft-deterministic-template-v1",
              source: "template"
            }
          }
        })
      })
    })

    expect(studio.queryByRole("alert")).toBeNull()
    expect(
      studio.getByText(/Template-Generated Draft \(Non-AI\)/i)
    ).toBeTruthy()
    expect(document.activeElement).toBe(document.body)
  })

  it("does not focus an error banner or jump scroll on successful initial copy generation", async () => {
    const successPending = createDeferredResponse()
    global.fetch = jest.fn().mockReturnValueOnce(successPending.promise) as any
    const cleanStudio = render(<AdStudio workspaceId="ws-123" />)
    advanceFromStep1ToStep2(cleanStudio)

    const cleanScroll = cleanStudio.getByTestId("ad-studio-scroll-container")
    const step2Heading = cleanStudio.getByRole("heading", {
      level: 2,
      name: "Step 2: Ad Copy Generation"
    })
    expect(document.activeElement).toBe(step2Heading)
    cleanScroll.scrollTop = 180
    fireEvent.click(
      cleanStudio.getByRole("button", {
        name: /Generate Ad Copy with Cloudflare AI/i
      })
    )
    expect(
      cleanStudio.getByTestId("copy-generation-loading-status")
    ).toBeTruthy()

    await act(async () => {
      successPending.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: { copy: mockCopy }
        })
      })
    })

    expect(cleanStudio.queryByRole("alert")).toBeNull()
    expect(cleanStudio.getByLabelText(/Headline/i)).toBeTruthy()
    expect(document.activeElement).toBe(step2Heading)
    expect(cleanScroll.scrollTop).toBe(180)
  })

  it("handles invalid Step 1 prerequisite cleanly in useAdStudio and AdStudio without calling fetch or setting copyGenerationError", async () => {
    // 1. Hook-level verification: clears stale copyGenerationError/copyFieldErrors/navigationError, populates Step 1 validationErrors, skips fetch
    const fetchSpy = jest.fn()
    global.fetch = fetchSpy as any

    const { result } = renderHook(() =>
      useAdStudio({
        currentStep: 2,
        config: {
          ...initialStudioConfig,
          productName: "",
          productDescription: ""
        },
        copyGenerationError: "Stale API error",
        copyGenerationErrorDetails: {
          message: "Stale API error",
          provider: "cloudflare"
        },
        copyFieldErrors: { headline: "Stale field error" },
        navigationError: "Stale nav error"
      })
    )

    let ok = true
    await act(async () => {
      ok = await result.current.handleGenerateCopy("ws-123")
    })

    expect(ok).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(result.current.validationErrors.productName).toBe(
      "Product name is required"
    )
    expect(result.current.validationErrors.productDescription).toBe(
      "Product description is required"
    )
    expect(result.current.copyGenerationError).toBeNull()
    expect(result.current.copyGenerationErrorDetails).toBeNull()
    expect(result.current.copyFieldErrors).toEqual({})
    expect(result.current.navigationError).toBe(
      "Complete required Step 1 configuration before generating ad copy: Product name is required"
    )

    // 2. Integrated AdStudio component verification with invalid Step 1 config on Step 2
    mockInitialHookStateOverride = {
      currentStep: 2,
      config: {
        ...initialStudioConfig,
        productName: "",
        productDescription: ""
      },
      copyGenerationError: "Please generate ad copy before proceeding to background generation.",
      navigationError: "Please generate ad copy before proceeding to background generation."
    }

    const studio = render(<AdStudio workspaceId="ws-123" />)
    const generateBtn = studio.getByRole("button", {
      name: /Generate Ad Copy with Cloudflare AI/i
    })
    generateBtn.focus()

    await act(async () => {
      fireEvent.click(generateBtn)
    })

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(studio.getByText("Cannot Generate Ad Copy")).toBeTruthy()
    expect(
      studio.getByText(
        "Complete required Step 1 configuration before generating ad copy: Product name is required"
      )
    ).toBeTruthy()
    expect(studio.queryByRole("button", { name: /Retry Cloudflare AI/i })).toBeNull()

    const alertBanner = studio.getByRole("alert")
    expect(document.activeElement).toBe(alertBanner)
    const announcementEl = studio.getByTestId("ad-studio-step-announcement")
    const firstChildNode = announcementEl.firstChild
    expect(announcementEl.textContent).toBe(
      "Step 2 validation error: Complete required Step 1 configuration before generating ad copy: Product name is required"
    )

    // Repeated attempt with Step 1 still invalid re-focuses alert and updates announcement child
    generateBtn.focus()
    await act(async () => {
      fireEvent.click(generateBtn)
    })
    expect(document.activeElement).toBe(alertBanner)
    expect(announcementEl.firstChild).not.toBe(firstChildNode)
  })
})
