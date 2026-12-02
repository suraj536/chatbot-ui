import React, { useState } from "react"
import { fireEvent, render } from "@testing-library/react"
import { AdVariationManager } from "@/components/adcraft/ad-variation-manager"
import { buildFourPresetVariations } from "@/lib/adcraft/composition-helpers"
import {
  initialAsset,
  initialStudioConfig,
  AdStudioConfig,
  GeneratedBackgroundItem
} from "@/lib/adcraft/use-ad-studio"
import { AdVariation, GeneratedAdCopy, MAX_AD_VARIATIONS } from "@/types/adcraft"

const mockRenderAdCompositionToCanvas = jest.fn()

jest.mock("../../lib/adcraft/canvas-renderer", () => {
  const actual = jest.requireActual("../../lib/adcraft/canvas-renderer")
  return {
    ...actual,
    renderAdCompositionToCanvas: (...args: any[]) =>
      mockRenderAdCompositionToCanvas(...args)
  }
})

describe("Phase 5.5 Step 4 — AdVariationManager Accessibility & Keyboard Interaction", () => {
  const sampleDataUrl =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

  const mockCopy: GeneratedAdCopy = {
    headline: "Clean Acoustic Precision",
    primaryText: "Studio reference sound engineered for all-day clarity.",
    description: "Free express delivery and two-year warranty.",
    callToAction: "Shop Now",
    visualDirection: "Matte black studio headphones on slate.",
    backgroundPrompt: "Sunlit minimalist slate pedestal backdrop",
    suggestedLayout: {
      textPlacement: "bottom",
      productPlacement: "floating"
    },
    headlineAlternatives: ["Precision Sound Anywhere"],
    copyAlternatives: ["Focused acoustics tuned for creators."]
  }

  const baseConfig: AdStudioConfig = {
    ...initialStudioConfig,
    productName: "Aero Studio",
    productDescription: "Wireless reference monitor headphones."
  }

  const bgOne: GeneratedBackgroundItem = {
    id: "bg-1",
    providerUsed: "cloudflare",
    modelUsed: "@cf/black-forest-labs/flux-2-klein-9b",
    promptUsed: "Sunlit slate pedestal",
    negativePromptUsed: "",
    formatUsed: "square",
    width: 1080,
    height: 1080,
    aspectRatio: "1:1",
    stabilityAspectRatio: "1:1",
    generatedAt: "2026-12-02T09:00:00.000Z",
    visual: {
      base64: sampleDataUrl.split(",")[1],
      format: "png",
      dataUrl: sampleDataUrl,
      aspectRatio: "1:1",
      finishReason: "SUCCESS"
    }
  }

  const bgTwo: GeneratedBackgroundItem = {
    ...bgOne,
    id: "bg-2",
    providerUsed: "stability",
    modelUsed: "stability-image-ultra"
  }

  beforeEach(() => {
    jest.clearAllMocks()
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

  function buildInitialList(): AdVariation[] {
    return buildFourPresetVariations({
      config: baseConfig,
      generatedCopy: mockCopy,
      baseEditableCopy: mockCopy,
      generatedBackgrounds: [bgOne, bgTwo],
      selectedBackgroundId: "bg-1",
      idPrefix: "step4"
    }).slice(0, 3)
  }

  const StatefulManager: React.FC<{
    initialItems?: AdVariation[]
    onGenerateSpy?: jest.Mock
    onAddSpy?: jest.Mock
    onRenameSpy?: jest.Mock
    onDeleteSpy?: jest.Mock
    onRestoreSpy?: jest.Mock
  }> = ({
    initialItems,
    onGenerateSpy,
    onAddSpy,
    onRenameSpy,
    onDeleteSpy,
    onRestoreSpy
  }) => {
    const [items, setItems] = useState<AdVariation[]>(
      () => initialItems ?? buildInitialList()
    )
    const [activeId, setActiveId] = useState<string>(
      () => (initialItems ?? buildInitialList())[0].id
    )

    return (
      <AdVariationManager
        variations={items}
        activeVariationId={activeId}
        config={baseConfig}
        productImage={initialAsset}
        logoImage={initialAsset}
        generatedBackgrounds={[bgOne, bgTwo]}
        selectedBackground={bgOne}
        exportFormat="png"
        exportQuality={0.92}
        isExporting={false}
        copyProvider="cloudflare"
        onSelectVariation={setActiveId}
        onGeneratePresetVariations={() => {
          onGenerateSpy?.()
        }}
        onAddVariation={() => {
          onAddSpy?.()
          const id = `added-${items.length + 1}`
          setItems(prev => [
            ...prev,
            {
              ...prev[0],
              id,
              name: `Added Variation ${items.length + 1}`
            }
          ])
          setActiveId(id)
          return id
        }}
        onRenameVariation={(id, name) => {
          const trimmed = name.trim()
          if (!trimmed) return false
          onRenameSpy?.(id, trimmed)
          setItems(prev =>
            prev.map(v => (v.id === id ? { ...v, name: trimmed } : v))
          )
          return true
        }}
        onDeleteVariation={id => {
          if (items.length <= 1) return false
          onDeleteSpy?.(id)
          const idx = items.findIndex(v => v.id === id)
          const remaining = items.filter(v => v.id !== id)
          setItems(remaining)
          if (activeId === id) {
            setActiveId(remaining[Math.min(idx, remaining.length - 1)].id)
          }
          return true
        }}
        onRestoreVariation={id => {
          onRestoreSpy?.(id)
        }}
        onVariationBackgroundChange={(id, backgroundId) => {
          setItems(prev =>
            prev.map(v =>
              v.id === id ? { ...v, backgroundId: backgroundId ?? undefined } : v
            )
          )
        }}
        onExportVariation={async () => true}
        onExportAllVariations={async () => true}
        onRegenerateVariationCopyAI={async () => true}
      />
    )
  }

  it("renders semantic <article> cards, decouples AdCanvasPreview from selection buttons, and avoids nested interactive elements", () => {
    const { getAllByRole, getByRole, getByTestId } = render(
      <StatefulManager />
    )

    const grid = getByRole("region", {
      name: /Ad variations comparison list/i
    })
    expect(grid.className).toContain("lg:grid-cols-1")
    expect(grid.className).toContain("xl:grid-cols-2")

    const articles = getAllByRole("article")
    expect(articles).toHaveLength(3)
    expect(articles[0].getAttribute("aria-label")).toContain(
      "Variation 1 of 3:"
    )

    const selectBtn1 = getByTestId("select-variation-step4-minimal")
    expect(selectBtn1.tagName).toBe("BUTTON")
    expect(selectBtn1.getAttribute("aria-pressed")).toBe("true")
    expect(selectBtn1.getAttribute("aria-label")).toContain("active")
    expect(selectBtn1.className).toContain("focus-visible:ring-2")
    expect(selectBtn1.className).toContain("after:inset-0")

    // Zero nested buttons, inputs, selects, canvas, or live regions inside selection <button>
    expect(
      selectBtn1.querySelector(
        "button, a, input, select, textarea, canvas, [role='alert'], [aria-live]"
      )
    ).toBeNull()

    // Preview canvas lives in the same wrapper as a sibling rather than inside <button>
    const preview1 = getByTestId("ad-variation-canvas-preview-step4-minimal")
    expect(selectBtn1.contains(preview1)).toBe(false)
  })

  it("exposes clear unique selection labels, updates aria-pressed & active badge, and applies focus rings to selects and wrapped buttons", () => {
    const { getByRole, getByTestId } = render(<StatefulManager />)

    const activeBadge = getByTestId("variation-manager-active-badge")
    expect(activeBadge.textContent).toContain("Variation 1 — Minimal")

    const selectBtn2 = getByTestId("select-variation-step4-bold")
    expect(selectBtn2.getAttribute("aria-pressed")).toBe("false")
    expect(selectBtn2.getAttribute("aria-label")).toContain(
      "Select variation 2 of 3"
    )
    expect(selectBtn2.getAttribute("aria-label")).not.toContain(", active")

    fireEvent.click(selectBtn2)
    expect(selectBtn2.getAttribute("aria-pressed")).toBe("true")
    expect(selectBtn2.getAttribute("aria-label")).toContain(", active")
    expect(activeBadge.textContent).toContain("Variation 2 — Bold")

    const modeSelect = getByRole("combobox", {
      name: /New variation preset mode/i
    })
    expect(modeSelect.className).toContain("focus-visible:ring-2")

    const bgSelect = getByRole("combobox", {
      name: /Background for Variation 1/i
    })
    expect(bgSelect.className).toContain("focus-visible:ring-2")

    const rewriteBtn = getByRole("button", {
      name: /AI Rewrite Active Copy/i
    })
    expect(rewriteBtn.className).toContain("whitespace-normal")
  })

  it("restores focus to Rename button on Save, Cancel, or Escape, and shows validation message for empty submit", () => {
    const onRenameSpy = jest.fn()
    const { container, getByLabelText, getByRole, getByTestId } = render(
      <StatefulManager onRenameSpy={onRenameSpy} />
    )

    const initialRenameBtn = getByRole("button", {
      name: "Rename Variation 1 — Minimal"
    })
    initialRenameBtn.focus()
    fireEvent.click(initialRenameBtn)

    // Focus moves into the inline rename input
    const renameInput = getByLabelText(
      "Rename Variation 1 — Minimal"
    ) as HTMLInputElement
    expect(document.activeElement).toBe(renameInput)

    // Escape cancels cleanly without renaming and restores focus to Rename button
    fireEvent.change(renameInput, { target: { value: "Temporary Name" } })
    fireEvent.keyDown(renameInput, { key: "Escape" })
    expect(onRenameSpy).not.toHaveBeenCalled()

    const restoredRenameBtn = getByRole("button", {
      name: "Rename Variation 1 — Minimal"
    })
    expect(document.activeElement).toBe(restoredRenameBtn)

    // Submitting whitespace shows accessible validation error and preserves edit form
    fireEvent.click(restoredRenameBtn)
    const inputForValidation = getByLabelText(
      "Rename Variation 1 — Minimal"
    ) as HTMLInputElement
    fireEvent.change(inputForValidation, { target: { value: "   " } })
    const form = container.querySelector("form")!
    fireEvent.submit(form)

    expect(inputForValidation.getAttribute("aria-invalid")).toBe("true")
    expect(getByTestId("variation-card-step4-minimal").textContent).toContain(
      "Variation name cannot be empty."
    )

    // Valid submit commits rename, announces update, and restores focus to renamed button
    fireEvent.change(inputForValidation, { target: { value: "Hero Spotlight" } })
    fireEvent.click(getByRole("button", { name: "Save" }))

    expect(onRenameSpy).toHaveBeenCalledWith("step4-minimal", "Hero Spotlight")
    const renamedBtn = getByRole("button", { name: "Rename Hero Spotlight" })
    expect(document.activeElement).toBe(renamedBtn)
    expect(getByTestId("variation-manager-live-status").textContent).toBe(
      "Variation renamed to Hero Spotlight."
    )
  })

  it("disambiguates duplicate variation action names and recovers focus cleanly on deletion", () => {
    const base = buildInitialList()
    const duplicates: AdVariation[] = [
      { ...base[0], id: "dup-1", name: "Hero Launch" },
      { ...base[1], id: "dup-2", name: "Hero Launch" },
      { ...base[2], id: "dup-3", name: "Editorial Unique" }
    ]

    const { getByRole, getByTestId, queryByTestId } = render(
      <StatefulManager initialItems={duplicates} />
    )

    // Duplicate names receive unique numbered action labels
    const renameDup1 = getByRole("button", {
      name: "Rename Hero Launch (variation 1)"
    })
    const renameDup2 = getByRole("button", {
      name: "Rename Hero Launch (variation 2)"
    })
    const deleteDup2 = getByRole("button", {
      name: "Delete Hero Launch (variation 2)"
    })
    expect(renameDup1).toBeTruthy()
    expect(renameDup2).toBeTruthy()

    // Deleting card 2 shifts focus cleanly to surviving card 3 selection button
    deleteDup2.focus()
    fireEvent.click(deleteDup2)

    expect(queryByTestId("variation-card-dup-2")).toBeNull()
    const survivingSelect3 = getByTestId("select-variation-dup-3")
    expect(document.activeElement).toBe(survivingSelect3)
    expect(getByTestId("variation-manager-live-status").textContent).toBe(
      "Variation deleted. 2 variations remaining."
    )
  })

  it("announces preset generation, add variation, and restore actions via live status region", () => {
    const onGenerateSpy = jest.fn()
    const onAddSpy = jest.fn()
    const onRestoreSpy = jest.fn()

    const { getByRole, getByTestId } = render(
      <StatefulManager
        onGenerateSpy={onGenerateSpy}
        onAddSpy={onAddSpy}
        onRestoreSpy={onRestoreSpy}
      />
    )

    const liveStatus = getByTestId("variation-manager-live-status")

    fireEvent.click(
      getByRole("button", { name: /Generate 4 Preset Variations/i })
    )
    expect(onGenerateSpy).toHaveBeenCalledTimes(1)
    expect(liveStatus.textContent).toBe("Generated 4 preset variations.")

    fireEvent.click(getByRole("button", { name: /Add Variation/i }))
    expect(onAddSpy).toHaveBeenCalledTimes(1)
    expect(liveStatus.textContent).toBe(
      `Added variation (4 of ${MAX_AD_VARIATIONS}).`
    )

    fireEvent.click(getByRole("button", { name: "Restore Variation 1 — Minimal" }))
    expect(onRestoreSpy).toHaveBeenCalledWith("step4-minimal")
    expect(liveStatus.textContent).toBe(
      "Variation restored to initial snapshot."
    )
  })
})
