import React from "react"
import { fireEvent, render } from "@testing-library/react"
import { Input } from "@/components/ui/input"
import { TextareaAutosize } from "@/components/ui/textarea-autosize"
import { AdStudioConfigStep } from "@/components/adcraft/ad-studio-config-step"
import { AdStudioCopyStep } from "@/components/adcraft/ad-studio-copy-step"
import {
  initialAsset,
  initialStudioConfig
} from "@/lib/adcraft/use-ad-studio"
import { GeneratedAdCopy } from "@/types/adcraft"

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: jest.fn()
  })
}))

describe("Phase 5.5 Step 1 — Shared Input/Textarea & Step 1-2 Accessibility", () => {
  const sampleCopy: GeneratedAdCopy = {
    headline: "Studio Acoustics Perfected",
    primaryText:
      "Balanced soundstage built for deep focus with 40-hour battery endurance.",
    description: "Includes USB-C fast charging and protective travel case.",
    callToAction: "Shop Now",
    visualDirection: "Minimalist studio pedestal",
    backgroundPrompt:
      "Clean sunlit stone pedestal with soft rim light and open framing",
    suggestedLayout: {
      textPlacement: "bottom",
      productPlacement: "center"
    },
    headlineAlternatives: ["Pure Focus Audio"],
    copyAlternatives: ["Wireless clarity crafted for long studio sessions."]
  }

  describe("Shared Input focus styling", () => {
    it("renders visible focus-visible ring classes without invalid focus:none utility", () => {
      const { getByLabelText } = render(
        <div>
          <label htmlFor="test-shared-input">Campaign Title</label>
          <Input id="test-shared-input" defaultValue="Launch" />
        </div>
      )

      const input = getByLabelText("Campaign Title") as HTMLInputElement
      expect(input.className).toContain("focus-visible:outline-none")
      expect(input.className).toContain("focus-visible:ring-2")
      expect(input.className).toContain("focus-visible:ring-ring")
      expect(input.className).toContain("focus-visible:ring-offset-2")
      expect(input.className).not.toContain("focus:none")
    })
  })

  describe("Shared TextareaAutosize accessibility & attribute forwarding", () => {
    it("forwards id, aria-* attributes, required, disabled, and focus-visible classes to the textarea", () => {
      const onValueChange = jest.fn()
      const { getByLabelText } = render(
        <div>
          <label htmlFor="autosize-desc">Product Notes</label>
          <p id="autosize-hint">Add brief product notes.</p>
          <TextareaAutosize
            id="autosize-desc"
            value="Initial note"
            onValueChange={onValueChange}
            aria-invalid={true}
            aria-describedby="autosize-hint"
            aria-required="true"
            required
            disabled={false}
          />
        </div>
      )

      const textarea = getByLabelText("Product Notes") as HTMLTextAreaElement
      expect(textarea.tagName).toBe("TEXTAREA")
      expect(textarea.id).toBe("autosize-desc")
      expect(textarea.getAttribute("aria-invalid")).toBe("true")
      expect(textarea.getAttribute("aria-describedby")).toBe("autosize-hint")
      expect(textarea.getAttribute("aria-required")).toBe("true")
      expect(textarea.required).toBe(true)
      expect(textarea.className).toContain("focus-visible:outline-none")
      expect(textarea.className).toContain("focus-visible:ring-2")
      expect(textarea.className).toContain("focus-visible:ring-ring")
      expect(textarea.className).toContain("focus-visible:ring-offset-2")

      fireEvent.change(textarea, { target: { value: "Updated note" } })
      expect(onValueChange).toHaveBeenCalledWith("Updated note")
    })
  })

  describe("AdStudioConfigStep accessibility (labels, dropzones, accordion, responsive wrap)", () => {
    const baseProps = {
      config: { ...initialStudioConfig },
      productImage: { ...initialAsset },
      logoImage: { ...initialAsset },
      validationErrors: {},
      onConfigChange: jest.fn(),
      onProductImageSelect: jest.fn().mockResolvedValue(true),
      onProductImageRemove: jest.fn(),
      onLogoImageSelect: jest.fn().mockResolvedValue(true),
      onLogoImageRemove: jest.fn(),
      onContinue: jest.fn()
    }

    it("associates Product Description label with TextareaAutosize and links validation alerts", () => {
      const { getByLabelText, getByText } = render(
        <AdStudioConfigStep
          {...baseProps}
          validationErrors={{
            productName: "Product name is required",
            productDescription: "Product description must be at least 10 characters"
          }}
        />
      )

      const nameInput = getByLabelText(/Product Name/i) as HTMLInputElement
      expect(nameInput.id).toBe("productName")
      expect(nameInput.getAttribute("aria-required")).toBe("true")
      expect(nameInput.getAttribute("aria-invalid")).toBe("true")
      expect(nameInput.getAttribute("aria-describedby")).toBe("productName-error")
      expect(getByText("Product name is required").getAttribute("role")).toBe(
        "alert"
      )

      const descTextarea = getByLabelText(
        /Product Description/i
      ) as HTMLTextAreaElement
      expect(descTextarea.tagName).toBe("TEXTAREA")
      expect(descTextarea.id).toBe("productDescription")
      expect(descTextarea.getAttribute("aria-required")).toBe("true")
      expect(descTextarea.getAttribute("aria-invalid")).toBe("true")
      expect(descTextarea.getAttribute("aria-describedby")).toBe(
        "productDescription-error"
      )
      expect(
        getByText(
          "Product description must be at least 10 characters"
        ).getAttribute("role")
      ).toBe("alert")
    })

    it("uses semantic focusable buttons for empty product and logo upload dropzones and triggers hidden file inputs", () => {
      const clickSpy = jest
        .spyOn(HTMLInputElement.prototype, "click")
        .mockImplementation(() => {})

      try {
        const { container, getByRole } = render(
          <AdStudioConfigStep {...baseProps} />
        )

        const fileInputs = Array.from(
          container.querySelectorAll('input[type="file"]')
        ) as HTMLInputElement[]
        expect(fileInputs).toHaveLength(2)
        fileInputs.forEach(input => {
          expect(input.getAttribute("aria-hidden")).toBe("true")
          expect(input.tabIndex).toBe(-1)
        })

        const productBtn = getByRole("button", {
          name: /Upload product image/i
        }) as HTMLButtonElement
        expect(productBtn.tagName).toBe("BUTTON")
        expect(productBtn.type).toBe("button")
        expect(productBtn.className).toContain("focus-visible:ring-2")

        const logoBtn = getByRole("button", {
          name: /Upload brand logo/i
        }) as HTMLButtonElement
        expect(logoBtn.tagName).toBe("BUTTON")
        expect(logoBtn.type).toBe("button")
        expect(logoBtn.className).toContain("focus-visible:ring-2")

        fireEvent.click(productBtn)
        expect(clickSpy).toHaveBeenCalledTimes(1)
        expect(clickSpy.mock.instances[0]).toBe(fileInputs[0])

        fireEvent.click(logoBtn)
        expect(clickSpy).toHaveBeenCalledTimes(2)
        expect(clickSpy.mock.instances[1]).toBe(fileInputs[1])
      } finally {
        clickSpy.mockRestore()
      }
    })

    it("exposes accessible semantic accordion trigger with aria-expanded and aria-controls", () => {
      const { container, getByRole } = render(
        <AdStudioConfigStep {...baseProps} />
      )

      const trigger = getByRole("button", {
        name: /Commercial Details & Campaign Settings/i
      }) as HTMLButtonElement

      expect(trigger.type).toBe("button")
      expect(trigger.getAttribute("aria-expanded")).toBe("false")
      expect(trigger.getAttribute("aria-controls")).toBe(
        "commercial-details-panel"
      )
      expect(trigger.querySelector("button")).toBeNull()
      expect(container.querySelector("#commercial-details-panel")).toBeNull()

      fireEvent.click(trigger)
      expect(trigger.getAttribute("aria-expanded")).toBe("true")
      expect(
        container.querySelector("#commercial-details-panel")
      ).toBeTruthy()

      fireEvent.click(trigger)
      expect(trigger.getAttribute("aria-expanded")).toBe("false")
      expect(container.querySelector("#commercial-details-panel")).toBeNull()
    })

    it("applies responsive wrapping classes to Step 1 footer and logo preview bar", () => {
      const { getByRole, getByText } = render(
        <AdStudioConfigStep
          {...baseProps}
          logoImage={{
            ...initialAsset,
            dataUrl: "data:image/png;base64,iVBORw0KGgo=",
            name: "brand.png",
            size: 1200
          }}
        />
      )

      const continueBtn = getByRole("button", {
        name: /Continue to Copy Generation/i
      })
      expect(continueBtn.className).toContain("whitespace-normal")
      expect(continueBtn.parentElement?.className).toContain("flex-wrap")

      const logoName = getByText("brand.png")
      const logoBar = logoName.closest(".flex")
      expect(logoBar?.parentElement?.className).toContain("flex-wrap")
    })
  })

  describe("AdStudioCopyStep accessibility (textarea label association & responsive wrap)", () => {
    const copyBaseProps = {
      workspaceId: "ws-123",
      config: { ...initialStudioConfig, productName: "Nova Headphones" },
      copyProvider: "cloudflare" as const,
      generatedCopy: sampleCopy,
      editableCopy: {
        headline: sampleCopy.headline,
        primaryText: sampleCopy.primaryText,
        description: sampleCopy.description,
        callToAction: sampleCopy.callToAction,
        backgroundPrompt: sampleCopy.backgroundPrompt
      },
      isGeneratingCopy: false,
      copyGenerationError: null,
      isCopyStale: true,
      onCopyProviderChange: jest.fn(),
      onCopyModelChange: jest.fn(),
      onCopyFieldChange: jest.fn(),
      onSelectHeadlineAlternative: jest.fn(),
      onSelectCopyAlternative: jest.fn(),
      onGenerateCopy: jest.fn().mockResolvedValue(true),
      onPrevStep: jest.fn(),
      onNextStep: jest.fn()
    }

    it("associates Primary Text, Description, and AI Background Prompt labels with rendered textareas", () => {
      const { container, getByLabelText } = render(
        <AdStudioCopyStep {...copyBaseProps} />
      )

      const primaryTextarea = getByLabelText(
        /Primary Text \(Body Copy\)/i
      ) as HTMLTextAreaElement
      expect(primaryTextarea.tagName).toBe("TEXTAREA")
      expect(primaryTextarea.id).toBe("copy-primaryText")
      expect(primaryTextarea.getAttribute("aria-required")).toBe("true")

      const descTextarea = getByLabelText(
        /Description \(Subtext \/ Feature Hook\)/i
      ) as HTMLTextAreaElement
      expect(descTextarea.tagName).toBe("TEXTAREA")
      expect(descTextarea.id).toBe("copy-description")
      expect(descTextarea.getAttribute("aria-required")).toBe("true")

      const bgPromptTextarea = getByLabelText(
        /AI Background Prompt/i
      ) as HTMLTextAreaElement
      expect(bgPromptTextarea.tagName).toBe("TEXTAREA")
      expect(bgPromptTextarea.id).toBe("copy-backgroundPrompt")
      expect(bgPromptTextarea.getAttribute("aria-required")).toBe("true")
      expect(bgPromptTextarea.getAttribute("aria-describedby")).toBe(
        "copy-backgroundPrompt-help"
      )
      expect(
        container.querySelector("#copy-backgroundPrompt-help")
      ).toBeTruthy()
    })

    it("applies flex-wrap and text wrapping classes to Step 2 ready/stale/footer bars", () => {
      const { getByRole, getByText, rerender } = render(
        <AdStudioCopyStep {...copyBaseProps} generatedCopy={null} isCopyStale={false} />
      )

      const generateBtn = getByRole("button", {
        name: /Generate Ad Copy with Cloudflare AI/i
      })
      expect(generateBtn.className).toContain("whitespace-normal")
      expect(generateBtn.parentElement?.className).toContain("flex-wrap")

      rerender(<AdStudioCopyStep {...copyBaseProps} isCopyStale={true} />)

      const regenBtn = getByRole("button", { name: /^Regenerate$/i })
      expect(regenBtn.parentElement?.className).toContain("flex-wrap")
      expect(getByText(/Back to Configuration/i).parentElement?.className).toContain(
        "flex-wrap"
      )
      expect(
        getByRole("button", {
          name: /Continue to Background Generation/i
        }).className
      ).toContain("whitespace-normal")
    })
  })
})
