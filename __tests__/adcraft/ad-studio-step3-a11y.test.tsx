import React, { useState } from "react"
import { fireEvent, render, within } from "@testing-library/react"
import { AdStudioComposeStep } from "@/components/adcraft/ad-studio-compose-step"
import {
  deriveReadableCtaTextColor,
  getProductIntegrationPresetPatch,
  resolveInitialCompositionStyling
} from "@/lib/adcraft/composition-helpers"
import {
  AdExportFormat,
  EditableAdCopy,
  initialAsset,
  initialStudioConfig
} from "@/lib/adcraft/use-ad-studio"
import { AdCompositionStyling, GeneratedAdCopy } from "@/types/adcraft"

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: jest.fn()
  })
}))

describe("Phase 5.5 Step 3 — AdStudioComposeStep Composition Controls Accessibility", () => {
  const sampleDataUrl =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

  const sampleCopy: GeneratedAdCopy = {
    headline: "Studio Clarity Unlocked",
    primaryText:
      "Acoustic wireless headphones engineered for effortless all-day focus.",
    description: "Includes USB-C fast charging and protective travel case.",
    callToAction: "Shop Now",
    visualDirection: "Centered matte black headphones on minimalist stone.",
    backgroundPrompt:
      "Warm sunlit studio pedestal with clean framing and soft shadows",
    suggestedLayout: {
      textPlacement: "bottom",
      productPlacement: "center",
      colorPaletteSuggestion: ["#2563EB", "#FF4500"]
    },
    headlineAlternatives: [
      "Studio Sound Reinvented",
      "Pure Fidelity Anywhere"
    ],
    copyAlternatives: [
      "Experience 40-hour wireless ANC built for deep focus.",
      "Crisp studio reference sound wherever you work."
    ]
  }

  interface HarnessProps {
    initialStyling?: Partial<AdCompositionStyling>
    initialFormat?: AdExportFormat
    initialQuality?: number
    colorPaletteSuggestion?: string[]
    onStyleChangeSpy?: jest.Mock
    onStylePatchSpy?: jest.Mock
    onSelectHeadlineSpy?: jest.Mock
    onSelectCopySpy?: jest.Mock
    onExportQualitySpy?: jest.Mock
  }

  const ComposeStepHarness: React.FC<HarnessProps> = ({
    initialStyling,
    initialFormat = "png",
    initialQuality = 0.92,
    colorPaletteSuggestion,
    onStyleChangeSpy,
    onStylePatchSpy,
    onSelectHeadlineSpy,
    onSelectCopySpy,
    onExportQualitySpy
  }) => {
    const activeCopy: GeneratedAdCopy = colorPaletteSuggestion
      ? {
          ...sampleCopy,
          suggestedLayout: {
            ...sampleCopy.suggestedLayout,
            colorPaletteSuggestion
          }
        }
      : sampleCopy
    const [editableCopy, setEditableCopy] = useState<EditableAdCopy>({
      headline: activeCopy.headline,
      primaryText: activeCopy.primaryText,
      description: activeCopy.description,
      callToAction: activeCopy.callToAction,
      backgroundPrompt: activeCopy.backgroundPrompt
    })
    const [badgeText, setBadgeText] = useState("$199 • 20% OFF")
    const [styling, setStyling] = useState<AdCompositionStyling>({
      ...resolveInitialCompositionStyling(activeCopy),
      accentColor: "#2563EB",
      textColor: "light",
      textPlacement: "bottom",
      productPlacement: "center",
      ...initialStyling
    })
    const [exportFormat, setExportFormat] =
      useState<AdExportFormat>(initialFormat)
    const [exportQuality, setExportQuality] = useState<number>(initialQuality)

    return (
      <AdStudioComposeStep
        config={{
          ...initialStudioConfig,
          productName: "Nova Headphones",
          price: "$199",
          offer: "20% OFF"
        }}
        generatedCopy={activeCopy}
        editableCopy={editableCopy}
        editableBadgeText={badgeText}
        productImage={{
          ...initialAsset,
          dataUrl: sampleDataUrl,
          name: "headphones-cutout.png",
          size: 4096,
          width: 512,
          height: 512,
          hasAlpha: true
        }}
        logoImage={{
          ...initialAsset,
          dataUrl: sampleDataUrl,
          name: "brand-logo.png",
          size: 1024
        }}
        compositionStyling={styling}
        compositionInput={null}
        compositionInputError={null}
        exportFormat={exportFormat}
        exportQuality={exportQuality}
        isExporting={false}
        exportError={null}
        lastExportResult={null}
        showInlinePreview={false}
        onCopyFieldChange={(field, value) =>
          setEditableCopy(prev => ({ ...prev, [field]: value }))
        }
        onSelectHeadlineAlternative={alt => {
          onSelectHeadlineSpy?.(alt)
          setEditableCopy(prev => ({ ...prev, headline: alt }))
        }}
        onSelectCopyAlternative={alt => {
          onSelectCopySpy?.(alt)
          setEditableCopy(prev => ({ ...prev, primaryText: alt }))
        }}
        onEditableBadgeTextChange={setBadgeText}
        onStyleChange={(field, value) => {
          onStyleChangeSpy?.(field, value)
          setStyling(prev => ({ ...prev, [field]: value }))
        }}
        onStylePatch={patch => {
          onStylePatchSpy?.(patch)
          setStyling(prev => ({ ...prev, ...patch }))
        }}
        onRestoreCopyFromGenerated={jest.fn()}
        onResetCompositionStyling={jest.fn()}
        onExportFormatChange={setExportFormat}
        onExportQualityChange={q => {
          onExportQualitySpy?.(q)
          setExportQuality(q)
        }}
        onExportAd={jest.fn().mockResolvedValue(true)}
        onPrevStep={jest.fn()}
      />
    )
  }

  it("gives every composition checkbox a unique contextual accessible name, visible focus indicator, and preserves toggle behavior", () => {
    const onStyleChangeSpy = jest.fn()
    const { getAllByRole, getByLabelText, getByRole } = render(
      <ComposeStepHarness onStyleChangeSpy={onStyleChangeSpy} />
    )

    const allCheckboxes = getAllByRole("checkbox") as HTMLInputElement[]
    expect(allCheckboxes).toHaveLength(6)

    const expectedCheckboxNames = [
      "Show Supporting Description",
      "Show Promotional Badge",
      "Show Logo",
      "Show Product",
      "Enable Drop Shadow",
      "Use Solid Background Color instead of AI Scene"
    ]

    expectedCheckboxNames.forEach(name => {
      const cb = getByRole("checkbox", { name }) as HTMLInputElement
      expect(cb.checked).toBe(
        name !== "Use Solid Background Color instead of AI Scene"
      )
      expect(cb.className).toContain("focus-visible:ring-2")
    })

    // Toggling Supporting Description visibility updates state and disables its textarea
    const showDescCb = getByRole("checkbox", {
      name: "Show Supporting Description"
    }) as HTMLInputElement
    const descInput = getByRole("textbox", {
      name: "Supporting Description"
    }) as HTMLTextAreaElement
    expect(descInput.disabled).toBe(false)

    fireEvent.click(showDescCb)
    expect(onStyleChangeSpy).toHaveBeenCalledWith("showDescription", false)
    expect(showDescCb.checked).toBe(false)
    expect(descInput.disabled).toBe(true)

    // Toggling Promotional Badge visibility updates state and disables badge input
    const showBadgeCb = getByRole("checkbox", {
      name: "Show Promotional Badge"
    }) as HTMLInputElement
    const badgeInput = getByLabelText(
      "Promotional Badge Text"
    ) as HTMLInputElement
    expect(badgeInput.disabled).toBe(false)

    fireEvent.click(showBadgeCb)
    expect(onStyleChangeSpy).toHaveBeenCalledWith("showBadge", false)
    expect(badgeInput.disabled).toBe(true)

    // Toggling Show Logo, Enable Drop Shadow, Solid Background, and Show Product
    fireEvent.click(getByRole("checkbox", { name: "Show Logo" }))
    expect(onStyleChangeSpy).toHaveBeenCalledWith("showLogo", false)

    fireEvent.click(getByRole("checkbox", { name: "Enable Drop Shadow" }))
    expect(onStyleChangeSpy).toHaveBeenCalledWith("productShadowEnabled", false)

    fireEvent.click(
      getByRole("checkbox", {
        name: "Use Solid Background Color instead of AI Scene"
      })
    )
    expect(onStyleChangeSpy).toHaveBeenCalledWith("useSolidBackground", true)
    expect(getByLabelText("Fill:")).toBeTruthy()

    const showProductCb = getByRole("checkbox", {
      name: "Show Product"
    }) as HTMLInputElement
    fireEvent.click(showProductCb)
    expect(onStyleChangeSpy).toHaveBeenCalledWith("showProduct", false)
    expect(showProductCb.checked).toBe(false)
  })

  it("groups Light/Dark text theme controls semantically, exposes aria-pressed, and handles custom text color", () => {
    const onStylePatchSpy = jest.fn()
    const { container, getByLabelText, getByRole } = render(
      <ComposeStepHarness onStylePatchSpy={onStylePatchSpy} />
    )

    const themeGroup = getByRole("group", { name: "Text Theme" })
    const lightBtn = within(themeGroup).getByRole("button", {
      name: /Light Text/i
    })
    const darkBtn = within(themeGroup).getByRole("button", {
      name: /Dark Text/i
    })

    expect(lightBtn.getAttribute("aria-pressed")).toBe("true")
    expect(darkBtn.getAttribute("aria-pressed")).toBe("false")

    fireEvent.click(darkBtn)
    expect(onStylePatchSpy).toHaveBeenCalledWith({
      textColor: "dark",
      customTextColor: undefined
    })
    expect(darkBtn.getAttribute("aria-pressed")).toBe("true")
    expect(lightBtn.getAttribute("aria-pressed")).toBe("false")

    // Choosing a custom text color unpresses both theme presets
    const customColorInput = getByLabelText(
      "Custom Text Color"
    ) as HTMLInputElement
    expect(customColorInput.className).toContain("focus-visible:ring-2")
    fireEvent.change(customColorInput, { target: { value: "#334155" } })

    expect(lightBtn.getAttribute("aria-pressed")).toBe("false")
    expect(darkBtn.getAttribute("aria-pressed")).toBe("false")

    // Restoring theme default re-selects the active theme preset and exposes focus ring
    const resetThemeBtn = getByRole("button", { name: "Use Theme Default" })
    expect(resetThemeBtn.className).toContain("focus-visible:ring-2")
    fireEvent.click(resetThemeBtn)
    expect(darkBtn.getAttribute("aria-pressed")).toBe("true")

    // Color pickers include visible keyboard focus rings
    const colorInputs = Array.from(
      container.querySelectorAll('input[type="color"]')
    ) as HTMLInputElement[]
    colorInputs.forEach(input => {
      expect(input.className).toContain("focus-visible:ring-2")
    })
  })

  it("groups Product Integration Presets and Headline/Primary Text alternatives with accessible pressed states", () => {
    const onStylePatchSpy = jest.fn()
    const onSelectHeadlineSpy = jest.fn()
    const onSelectCopySpy = jest.fn()

    const { getByLabelText, getByRole } = render(
      <ComposeStepHarness
        onStylePatchSpy={onStylePatchSpy}
        onSelectHeadlineSpy={onSelectHeadlineSpy}
        onSelectCopySpy={onSelectCopySpy}
      />
    )

    // Keep unique Headline textbox lookup intact alongside Headline Alternatives group
    const headlineInput = getByLabelText(/Headline/i) as HTMLInputElement
    expect(headlineInput.id).toBe("compose-headline")

    // Product Integration Presets group
    const presetGroup = getByRole("group", {
      name: /Product Integration Presets/i
    })
    const standardPreset = within(presetGroup).getByRole("button", {
      name: "Centered Product"
    })
    const floatingPreset = within(presetGroup).getByRole("button", {
      name: "Floating Product"
    })

    expect(standardPreset.getAttribute("aria-pressed")).toBe("true")
    expect(floatingPreset.getAttribute("aria-pressed")).toBe("false")

    fireEvent.click(floatingPreset)
    expect(onStylePatchSpy).toHaveBeenCalledWith(
      getProductIntegrationPresetPatch("floating")
    )
    expect(floatingPreset.getAttribute("aria-pressed")).toBe("true")
    expect(standardPreset.getAttribute("aria-pressed")).toBe("false")

    // Headline Alternatives group
    const headlineGroup = getByRole("group", { name: "Headline Alternatives" })
    const altHeadline1 = within(headlineGroup).getByRole("button", {
      name: "Studio Sound Reinvented"
    })
    const altHeadline2 = within(headlineGroup).getByRole("button", {
      name: "Pure Fidelity Anywhere"
    })

    expect(altHeadline1.getAttribute("aria-pressed")).toBe("false")
    expect(altHeadline1.className).toContain("focus-visible:ring-2")

    fireEvent.click(altHeadline1)
    expect(onSelectHeadlineSpy).toHaveBeenCalledWith("Studio Sound Reinvented")
    expect(altHeadline1.getAttribute("aria-pressed")).toBe("true")
    expect(altHeadline2.getAttribute("aria-pressed")).toBe("false")
    expect(headlineInput.value).toBe("Studio Sound Reinvented")

    // Primary Text Alternatives group
    const copyGroup = getByRole("group", { name: "Primary Text Alternatives" })
    const altCopy1 = within(copyGroup).getByRole("button", {
      name: "Experience 40-hour wireless ANC built for deep focus."
    })
    const altCopy2 = within(copyGroup).getByRole("button", {
      name: "Crisp studio reference sound wherever you work."
    })

    expect(altCopy1.getAttribute("aria-pressed")).toBe("false")
    expect(altCopy2.className).toContain("focus-visible:ring-2")

    fireEvent.click(altCopy2)
    expect(onSelectCopySpy).toHaveBeenCalledWith(
      "Crisp studio reference sound wherever you work."
    )
    expect(altCopy2.getAttribute("aria-pressed")).toBe("true")
    expect(altCopy1.getAttribute("aria-pressed")).toBe("false")
  })

  it("exposes accent swatch accessible names, aria-pressed state, focus rings, and CTA text presets", () => {
    const onStylePatchSpy = jest.fn()
    const { getByRole } = render(
      <ComposeStepHarness onStylePatchSpy={onStylePatchSpy} />
    )

    const swatchGroup = getByRole("group", {
      name: /CTA & Badge Accent Color Swatches/i
    })
    const swatchButtons = within(swatchGroup).getAllByRole("button")
    const swatchLabels = swatchButtons.map(
      btn => btn.getAttribute("aria-label") || ""
    )
    expect(new Set(swatchLabels).size).toBe(swatchButtons.length)
    swatchLabels.forEach(label => {
      expect(label).toMatch(
        /^Select accent color [A-Za-z][A-Za-z ]+ \(#[0-9A-Fa-f]{3,6}\)(?:, selected)?$/
      )
    })

    const blueSwatch = within(swatchGroup).getByRole("button", {
      name: "Select accent color Royal Blue (#2563EB), selected"
    })
    const orangeSwatch = within(swatchGroup).getByRole("button", {
      name: "Select accent color Flame Orange (#FF4500)"
    })
    within(swatchGroup).getByRole("button", {
      name: "Select accent color Emerald Green (#16A34A)"
    })
    within(swatchGroup).getByRole("button", {
      name: "Select accent color Crimson Red (#DC2626)"
    })
    within(swatchGroup).getByRole("button", {
      name: "Select accent color Violet Purple (#7C3AED)"
    })
    within(swatchGroup).getByRole("button", {
      name: "Select accent color Charcoal Black (#111827)"
    })

    expect(blueSwatch.getAttribute("title")).toBe("Royal Blue (#2563EB)")
    expect(orangeSwatch.getAttribute("title")).toBe("Flame Orange (#FF4500)")
    expect(blueSwatch.getAttribute("aria-pressed")).toBe("true")
    expect(orangeSwatch.getAttribute("aria-pressed")).toBe("false")
    expect(blueSwatch.className).toContain("focus-visible:ring-2")
    expect(orangeSwatch.className).toContain("focus-visible:ring-2")

    const ctaTextGroup = getByRole("group", {
      name: /CTA & Badge Text Color Presets/i
    })
    const whiteBtn = within(ctaTextGroup).getByRole("button", { name: "White" })
    const darkBtn = within(ctaTextGroup).getByRole("button", { name: "Dark" })

    expect(whiteBtn.getAttribute("aria-pressed")).toBe("true")
    expect(darkBtn.getAttribute("aria-pressed")).toBe("false")

    fireEvent.click(orangeSwatch)
    expect(onStylePatchSpy).toHaveBeenCalledWith({
      accentColor: "#FF4500",
      ctaTextColor: deriveReadableCtaTextColor("#FF4500")
    })
    expect(orangeSwatch.getAttribute("aria-pressed")).toBe("true")
    expect(orangeSwatch.getAttribute("aria-label")).toBe(
      "Select accent color Flame Orange (#FF4500), selected"
    )
    expect(blueSwatch.getAttribute("aria-pressed")).toBe("false")
    expect(blueSwatch.getAttribute("aria-label")).toBe(
      "Select accent color Royal Blue (#2563EB)"
    )
    expect(darkBtn.getAttribute("aria-pressed")).toBe("true")
    expect(whiteBtn.getAttribute("aria-pressed")).toBe("false")

    fireEvent.click(whiteBtn)
    expect(whiteBtn.getAttribute("aria-pressed")).toBe("true")
    expect(darkBtn.getAttribute("aria-pressed")).toBe("false")

    fireEvent.click(darkBtn)
    expect(darkBtn.getAttribute("aria-pressed")).toBe("true")
    expect(whiteBtn.getAttribute("aria-pressed")).toBe("false")
  })

  it("derives human-readable accessible names for non-preset AI palette swatches", () => {
    const { getByRole } = render(
      <ComposeStepHarness
        colorPaletteSuggestion={["#0F172A", "#06B6D4", "#F8FAFC"]}
        initialStyling={{ accentColor: "#06B6D4" }}
      />
    )

    const swatchGroup = getByRole("group", {
      name: /CTA & Badge Accent Color Swatches/i
    })
    const cyanSwatch = within(swatchGroup).getByRole("button", {
      name: "Select accent color Teal (#06B6D4), selected"
    })
    const navySwatch = within(swatchGroup).getByRole("button", {
      name: "Select accent color Dark Blue (#0F172A)"
    })
    const offWhiteSwatch = within(swatchGroup).getByRole("button", {
      name: "Select accent color White (#F8FAFC)"
    })

    expect(cyanSwatch.getAttribute("aria-pressed")).toBe("true")
    expect(navySwatch.getAttribute("aria-pressed")).toBe("false")
    expect(offWhiteSwatch.getAttribute("aria-pressed")).toBe("false")

    const allButtons = within(swatchGroup).getAllByRole("button")
    allButtons.forEach(button => {
      expect(button.getAttribute("aria-label")).toMatch(
        /^Select accent color [A-Za-z][A-Za-z ]+ \(#[0-9A-Fa-f]{3,6}\)(?:, selected)?$/
      )
    })
  })

  it("provides meaningful aria-valuetext, focus rings, and preserved min/max/step behavior across all 11 sliders including Auto & PNG Lossless modes", () => {
    const onExportQualitySpy = jest.fn()
    const { getAllByRole, getByLabelText, getByRole } = render(
      <ComposeStepHarness onExportQualitySpy={onExportQualitySpy} />
    )

    const sliders = getAllByRole("slider") as HTMLInputElement[]
    expect(sliders).toHaveLength(11)
    sliders.forEach(slider => {
      expect(slider.className).toContain("focus-visible:ring-2")
    })

    const sizeSlider = getByRole("slider", {
      name: "Product Size"
    }) as HTMLInputElement
    expect(sizeSlider.getAttribute("aria-valuetext")).toBe("100%")
    expect(sizeSlider.min).toBe("0.5")
    expect(sizeSlider.max).toBe("1.25")
    expect(sizeSlider.step).toBe("0.05")
    fireEvent.change(sizeSlider, { target: { value: "0.75" } })
    expect(sizeSlider.getAttribute("aria-valuetext")).toBe("75%")

    const offsetXSlider = getByRole("slider", {
      name: "Horizontal Position"
    }) as HTMLInputElement
    expect(offsetXSlider.getAttribute("aria-valuetext")).toBe("0% (default)")
    fireEvent.change(offsetXSlider, { target: { value: "25" } })
    expect(offsetXSlider.getAttribute("aria-valuetext")).toBe("25% right")
    fireEvent.change(offsetXSlider, { target: { value: "-25" } })
    expect(offsetXSlider.getAttribute("aria-valuetext")).toBe("25% left")

    const offsetYSlider = getByRole("slider", {
      name: "Vertical Position"
    }) as HTMLInputElement
    expect(offsetYSlider.getAttribute("aria-valuetext")).toBe("0% (default)")
    fireEvent.change(offsetYSlider, { target: { value: "20" } })
    expect(offsetYSlider.getAttribute("aria-valuetext")).toBe("20% down")
    fireEvent.change(offsetYSlider, { target: { value: "-30" } })
    expect(offsetYSlider.getAttribute("aria-valuetext")).toBe("30% up")

    const opacitySlider = getByRole("slider", {
      name: "Product Opacity"
    }) as HTMLInputElement
    expect(opacitySlider.getAttribute("aria-valuetext")).toBe("100%")
    fireEvent.change(opacitySlider, { target: { value: "0.75" } })
    expect(opacitySlider.getAttribute("aria-valuetext")).toBe("75%")

    const shadowIntensitySlider = getByRole("slider", {
      name: "Shadow Intensity"
    }) as HTMLInputElement
    expect(shadowIntensitySlider.getAttribute("aria-valuetext")).toBe("35%")
    fireEvent.change(shadowIntensitySlider, { target: { value: "0.6" } })
    expect(shadowIntensitySlider.getAttribute("aria-valuetext")).toBe("60%")

    const shadowBlurSlider = getByRole("slider", {
      name: "Shadow Blur"
    }) as HTMLInputElement
    expect(shadowBlurSlider.getAttribute("aria-valuetext")).toBe("28 pixels")
    fireEvent.change(shadowBlurSlider, { target: { value: "40" } })
    expect(shadowBlurSlider.getAttribute("aria-valuetext")).toBe("40 pixels")

    const shadowXSlider = getByRole("slider", {
      name: "Shadow Offset X"
    }) as HTMLInputElement
    expect(shadowXSlider.getAttribute("aria-valuetext")).toBe("0 pixels")
    fireEvent.change(shadowXSlider, { target: { value: "12" } })
    expect(shadowXSlider.getAttribute("aria-valuetext")).toBe(
      "12 pixels right"
    )
    fireEvent.change(shadowXSlider, { target: { value: "-8" } })
    expect(shadowXSlider.getAttribute("aria-valuetext")).toBe("8 pixels left")

    const shadowYSlider = getByRole("slider", {
      name: "Shadow Offset Y"
    }) as HTMLInputElement
    expect(shadowYSlider.getAttribute("aria-valuetext")).toBe("14 pixels down")
    fireEvent.change(shadowYSlider, { target: { value: "0" } })
    expect(shadowYSlider.getAttribute("aria-valuetext")).toBe("0 pixels")
    fireEvent.change(shadowYSlider, { target: { value: "-6" } })
    expect(shadowYSlider.getAttribute("aria-valuetext")).toBe("6 pixels up")

    // Overlay Opacity stays truthfully "Auto" when undefined before adjustment
    const overlaySlider = getByRole("slider", {
      name: "Overlay Opacity"
    }) as HTMLInputElement
    expect(overlaySlider.getAttribute("aria-valuetext")).toBe("Auto")
    fireEvent.change(overlaySlider, { target: { value: "0.65" } })
    expect(overlaySlider.getAttribute("aria-valuetext")).toBe("65%")

    const fontScaleSlider = getByRole("slider", {
      name: "Typography Scale"
    }) as HTMLInputElement
    expect(fontScaleSlider.getAttribute("aria-valuetext")).toBe("100%")
    fireEvent.change(fontScaleSlider, { target: { value: "1.15" } })
    expect(fontScaleSlider.getAttribute("aria-valuetext")).toBe("115%")

    // Compression Quality truthfully reports Lossless (100%) when disabled for PNG
    const qualitySlider = getByRole("slider", {
      name: "Compression Quality"
    }) as HTMLInputElement
    expect(qualitySlider.disabled).toBe(true)
    expect(qualitySlider.getAttribute("aria-valuetext")).toBe("Lossless (100%)")

    fireEvent.change(getByLabelText("Export Image Format"), {
      target: { value: "jpeg" }
    })
    expect(qualitySlider.disabled).toBe(false)
    expect(qualitySlider.getAttribute("aria-valuetext")).toBe("92%")

    fireEvent.change(qualitySlider, { target: { value: "0.86" } })
    expect(onExportQualitySpy).toHaveBeenCalledWith(0.86)
    expect(qualitySlider.getAttribute("aria-valuetext")).toBe("86%")
  })
})
