import React from "react"
import { act, fireEvent, render, waitFor, within } from "@testing-library/react"
import { AdStudio } from "@/components/adcraft/ad-studio"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from "@/components/ui/alert-dialog"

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

function mockStudioCopySuccessFetch() {
  global.fetch = jest.fn().mockImplementation(async (input: any) => {
    const url = typeof input === "string" ? input : input?.url || ""
    if (url.includes("/api/adcraft/generate-copy")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          copy: {
            headline: "Stage 2A Headline",
            primaryText:
              "Primary body copy generated during Stage 2A verification.",
            description: "Supporting light-mode copy",
            callToAction: "Shop Now",
            headlineAlternatives: ["Stage 2A Headline"],
            copyAlternatives: [
              "Primary body copy generated during Stage 2A verification."
            ],
            suggestedColors: ["#202633", "#C49A52"],
            backgroundPrompt:
              "Minimalist warm daylight pedestal on clean soft stone surface"
          },
          provider: "Cloudflare Workers AI",
          model: "@cf/meta/llama-3.1-8b-instruct-fp8",
          source: "ai"
        })
      } as any
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        visual: {
          imageDataUrl: buildValidPngDataUrl(512, 512),
          mimeType: "image/png",
          promptUsed: "Clean daylight product backdrop",
          provider: "Stability AI",
          modelId: "stability-image-ultra",
          aspectRatio: "1:1"
        }
      })
    } as any
  }) as any
}

describe("Phase 5.6 Stage 2A — Compact Studio Header, Reset Confirmation & Pipeline Stepper", () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
    mockStudioCopySuccessFetch()
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it("renders light-mode AlertDialog overlay and elevated card surface", () => {
    const { getByRole } = render(
      <AlertDialog defaultOpen>
        <AlertDialogTrigger type="button">Open Alert</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Action</AlertDialogTitle>
            <AlertDialogDescription>
              Check light-mode tokens.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
            <AlertDialogAction type="button">Continue</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    )

    const dialog = getByRole("alertdialog")
    expect(dialog.className).toContain("bg-card")
    expect(dialog.className).toContain("text-card-foreground")
    expect(dialog.className).toContain("border-border")
    expect(dialog.className).toContain("shadow-elevated")
    expect(dialog.className).not.toContain("bg-background")

    const overlay = document.querySelector('[class*="backdrop-blur-"]')
    expect(overlay?.className).toContain("bg-foreground/20")
  })

  it("renders the compact command header and light-mode 4-step pipeline while preserving step attributes and Back to Chat navigation", () => {
    const studio = render(<AdStudio workspaceId="ws-123" />)

    const header = studio.getByRole("banner", {
      name: "Studio workspace header"
    })
    expect(header.className).toContain("bg-card")
    expect(header.className).toContain("shadow-surface")
    expect(within(header).getByText("AdCraft Advertisement Studio")).toBeTruthy()
    expect(within(header).getByText("AI Powered").className).toContain(
      "bg-brand-gold-subtle"
    )
    expect(within(header).getByText(/Format: Square/i).className).toContain(
      "bg-brand-blue-subtle"
    )

    fireEvent.click(within(header).getByRole("button", { name: /Back to Chat/i }))
    expect(mockRouterPush).toHaveBeenCalledWith("/ws-123/chat")

    const progressNav = studio.getByRole("navigation", {
      name: "Advertisement Studio progress"
    })
    const step1Btn = within(progressNav).getByRole("button", {
      name: /Step 1: Configuration & Assets/i
    })
    const step2Btn = within(progressNav).getByRole("button", {
      name: /Step 2: Ad Copy Generation/i
    })
    const step3Btn = within(progressNav).getByRole("button", {
      name: /Step 3: Background Generation/i
    })
    const step4Btn = within(progressNav).getByRole("button", {
      name: /Step 4: Composition & Export/i
    })

    expect(step1Btn.getAttribute("aria-current")).toBe("step")
    expect(step1Btn.className).toContain("border-brand-gold")
    expect(step2Btn.getAttribute("aria-current")).toBeNull()
    expect((step3Btn as HTMLButtonElement).disabled).toBe(true)
    expect((step4Btn as HTMLButtonElement).disabled).toBe(true)
  })

  it("canceling Reset Studio preserves entered work and restores focus to the Reset Studio button", async () => {
    const studio = render(<AdStudio workspaceId="ws-123" />)

    const nameInput = studio.getByLabelText(/Product Name/i) as HTMLInputElement
    fireEvent.change(nameInput, {
      target: { value: "Keep My Campaign" }
    })

    const resetTrigger = studio.getByRole("button", { name: /Reset Studio/i })
    await act(async () => {
      fireEvent.click(resetTrigger)
    })

    const alertDialog = studio.getByRole("alertdialog")
    expect(
      within(alertDialog).getByText("Reset Studio workspace?")
    ).toBeTruthy()

    await act(async () => {
      fireEvent.click(
        within(alertDialog).getByRole("button", { name: "Cancel" })
      )
    })

    expect(studio.queryByRole("alertdialog")).toBeNull()
    expect(
      (studio.getByLabelText(/Product Name/i) as HTMLInputElement).value
    ).toBe("Keep My Campaign")
    await waitFor(() => {
      expect(document.activeElement).toBe(resetTrigger)
    })
  })

  it("confirming Reset Studio resets state across steps, returns to Step 1, focuses Step 1 heading, and announces reset", async () => {
    const studio = render(<AdStudio workspaceId="ws-123" />)
    const scrollContainer = studio.getByTestId("ad-studio-scroll-container")
    const announcement = studio.getByTestId("ad-studio-step-announcement")

    // Populate Step 1 & advance to Step 2 with generated copy
    fireEvent.change(studio.getByLabelText(/Product Name/i), {
      target: { value: "Transient Brand" }
    })
    fireEvent.change(studio.getByLabelText(/Product Description/i), {
      target: {
        value: "Minimal desktop lamp designed for focused daylight clarity."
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

    expect(
      studio.getByRole("heading", { level: 2, name: "Step 2: Ad Copy Generation" })
    ).toBeTruthy()

    scrollContainer.scrollTop = 240

    // Open Reset confirmation and confirm
    await act(async () => {
      fireEvent.click(studio.getByRole("button", { name: /Reset Studio/i }))
    })
    const dialog = studio.getByRole("alertdialog")
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Confirm Reset" })
      )
    })

    expect(studio.queryByRole("alertdialog")).toBeNull()
    const step1Heading = studio.getByRole("heading", {
      level: 2,
      name: "Step 1: Configuration & Assets"
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(step1Heading)
    })
    expect(scrollContainer.scrollTop).toBe(0)
    expect(announcement.textContent).toBe(
      "Studio workspace reset. Step 1 of 4: Configuration & Assets"
    )
    expect(
      (studio.getByLabelText(/Product Name/i) as HTMLInputElement).value
    ).toBe("")
    expect(
      (studio.getByLabelText(/Product Description/i) as HTMLTextAreaElement)
        .value
    ).toBe("")
    const step3Btn = studio.getByRole("button", {
      name: /Step 3: Background Generation/i
    }) as HTMLButtonElement
    expect(step3Btn.disabled).toBe(true)
  })

  it("confirming Reset Studio while already on Step 1 clears Step 1 errors, focuses Step 1 heading, and announces reset", async () => {
    const studio = render(<AdStudio workspaceId="ws-123" />)
    const announcement = studio.getByTestId("ad-studio-step-announcement")

    // Trigger Step 1 validation error then Reset Studio
    fireEvent.change(studio.getByLabelText(/Product Name/i), {
      target: { value: "Step 1 Draft" }
    })
    fireEvent.click(
      studio.getByRole("button", { name: /Continue to Copy Generation/i })
    )
    expect(studio.getAllByRole("alert").length).toBeGreaterThan(0)

    await act(async () => {
      fireEvent.click(studio.getByRole("button", { name: /Reset Studio/i }))
    })
    const dialog = studio.getByRole("alertdialog")
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Confirm Reset" })
      )
    })

    expect(studio.queryByRole("alertdialog")).toBeNull()
    const step1Heading = studio.getByRole("heading", {
      level: 2,
      name: "Step 1: Configuration & Assets"
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(step1Heading)
    })
    expect(announcement.textContent).toBe(
      "Studio workspace reset. Step 1 of 4: Configuration & Assets"
    )
    expect(
      (studio.getByLabelText(/Product Name/i) as HTMLInputElement).value
    ).toBe("")
    expect(studio.queryAllByRole("alert").length).toBe(0)
  })
})
