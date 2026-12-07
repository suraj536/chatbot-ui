import React from "react"
import { act, fireEvent, render, within } from "@testing-library/react"
import { AdStudio } from "@/components/adcraft/ad-studio"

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
              headline: "Stage 4 Integrated Studio Headline",
              primaryText:
                "Cohesive light-mode workflow across header, stepper, artboard, composition, and variation cards.",
              description: "End-to-end verification pass",
              callToAction: "Shop Now",
              visualDirection:
                "Minimalist daylight studio scene with crisp soft shadows.",
              backgroundPrompt:
                "Clean minimalist warm stone studio tabletop bathed in diffused daylight",
              suggestedLayout: {
                textPlacement: "bottom",
                productPlacement: "center",
                colorPaletteSuggestion: ["#C49A52", "#4779B8"]
              },
              headlineAlternatives: ["Stage 4 Integrated Studio Headline"],
              copyAlternatives: [
                "Cohesive light-mode workflow across header, stepper, artboard, composition, and variation cards."
              ]
            },
            metadata: {
              provider: "cloudflare",
              model: "@cf/meta/llama-3.1-8b-instruct-fp8",
              generatedAt: "2026-12-07T04:45:00Z"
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
            generatedAt: "2026-12-07T04:45:00Z",
            promptLength: 72
          }
        }
      })
    } as any
  }) as any
}

function assertIntegratedLightModeTokens(container: HTMLElement) {
  const nodes = container.querySelectorAll("[class]")
  nodes.forEach(node => {
    const cls = node.getAttribute("class") || ""
    expect(cls).not.toMatch(/(?:^|\s)dark:/)
    expect(cls).not.toMatch(/(?:^|\s)shadow-xs(?:\s|$)/)
    expect(cls).not.toMatch(/(?:^|\s)shadow-2xs(?:\s|$)/)
  })
}

describe("Phase 5.6 Stage 4 — Integrated Studio Navigation, Blocker Action Styling & Artboard Sync", () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
    mockStudioFetch()
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it("uses light-mode outline tokens (bg-card and hover:bg-secondary) on the Stage 2A blocker recovery button", async () => {
    const studio = render(<AdStudio workspaceId="ws-stage4" />)

    // Advance cleanly through Steps 1 -> 2 -> 3 -> 4
    fireEvent.change(studio.getByLabelText(/Product Name/i), {
      target: { value: "Solstice Luminaire" }
    })
    fireEvent.change(studio.getByLabelText(/Product Description/i), {
      target: {
        value: "Machined aluminum studio desk light with soft warm daylight rendering."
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

    // Clear Headline on Step 4, go Back to Step 3, then try Continue -> triggers cross-step blocker CTA
    fireEvent.change(studio.getByLabelText(/Headline/i), {
      target: { value: "" }
    })
    fireEvent.click(
      studio.getAllByRole("button", { name: /Back to Background Generation/i })[0]
    )
    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Composition & Export/i })
    )

    const recoveryButton = studio.getByRole("button", {
      name: "Go to Step 2 to fix"
    })
    expect(recoveryButton.className).toContain("bg-card")
    expect(recoveryButton.className).toContain("hover:bg-secondary")
    expect(recoveryButton.className).not.toContain("hover:bg-muted")
  })

  it("synchronizes Steps 1-4 transitions, shared Step 4 canvas preview, variation manager badges, and light-mode tokens without dark utilities", async () => {
    const studio = render(<AdStudio workspaceId="ws-stage4" />)
    assertIntegratedLightModeTokens(studio.container)

    fireEvent.change(studio.getByLabelText(/Product Name/i), {
      target: { value: "Solstice Luminaire" }
    })
    fireEvent.change(studio.getByLabelText(/Product Description/i), {
      target: {
        value: "Machined aluminum studio desk light with soft warm daylight rendering."
      }
    })

    // Step 1 -> Step 2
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
    assertIntegratedLightModeTokens(studio.container)

    // Step 2 -> Step 3 -> Generate Visual -> Step 4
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
    assertIntegratedLightModeTokens(studio.container)

    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Composition & Export/i })
    )

    // Verify full integrated Step 4 experience
    assertIntegratedLightModeTokens(studio.container)
    expect(studio.getAllByTestId("ad-canvas-preview")).toHaveLength(1)

    const artboard = studio.getByRole("complementary", {
      name: "Creative artboard preview"
    })
    expect(within(artboard).getByText("Live Canvas Composition")).toBeTruthy()
    expect(within(artboard).getByText("Live Canvas")).toBeTruthy()

    expect(studio.getByTestId("ad-variation-manager")).toBeTruthy()
    expect(
      studio.getByRole("button", { name: /Export & Download Advertisement/i })
    ).toBeTruthy()

    // Collapse preview on narrow viewports stays interactive cleanly on Step 4
    const collapseBtn = within(artboard).getByRole("button", {
      name: /Hide preview/i
    })
    fireEvent.click(collapseBtn)
    expect(collapseBtn.getAttribute("aria-expanded")).toBe("false")
  })
})
