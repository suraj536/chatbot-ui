import {
  AdCompositionError,
  AdCompositionInput,
  AdCompositionInputSchema,
  AdFormatName,
  AdLayoutError
} from "@/types/adcraft"
import {
  calculateAdLayout,
  calculateBackgroundCover,
  calculateProductPlacement,
  fitWithinBox,
  getFormatSafeMargins
} from "@/lib/adcraft/ad-layout-engine"
import {
  drawRoundedRect,
  fitSingleLineText,
  fitTextToBox,
  loadImage,
  renderAdComposition,
  renderAdCompositionToCanvas,
  wrapText,
  wrapTextLines
} from "@/lib/adcraft/canvas-renderer"

describe("AdCraft Phase A3: Ad Layout Engine & Composition Utilities", () => {
  const baseInput: AdCompositionInput = {
    format: "square",
    backgroundImage: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    productImage: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    headline: "Unleash Pure Sound",
    primaryText: "Experience premium active noise cancellation with 40-hour battery life.",
    callToAction: "Shop Now",
    styling: {
      textPlacement: "bottom",
      productPlacement: "center",
      primaryColor: "#000000",
      accentColor: "#FF4500",
      textColor: "light"
    },
    outputFormat: "png",
    quality: 0.92
  }

  describe("1. Safe Margins Calculation", () => {
    it("returns conservative safe margins for story format (top 250px, bottom 320px)", () => {
      const margins = getFormatSafeMargins("story")
      expect(margins.top).toBe(250)
      expect(margins.bottom).toBe(320)
      expect(margins.left).toBe(70)
      expect(margins.right).toBe(70)
    })

    it("returns standard safe margins for square, portrait, and landscape formats", () => {
      const squareMargins = getFormatSafeMargins("square")
      expect(squareMargins.top).toBe(60)
      expect(squareMargins.bottom).toBe(60)

      const portraitMargins = getFormatSafeMargins("portrait")
      expect(portraitMargins.top).toBe(60)
      expect(portraitMargins.bottom).toBe(60)

      const landscapeMargins = getFormatSafeMargins("landscape")
      expect(landscapeMargins.top).toBe(50)
      expect(landscapeMargins.bottom).toBe(50)
    })
  })

  describe("2. Background Cover Calculation", () => {
    it("matches canvas dimensions exactly when aspect ratios are identical", () => {
      const cover = calculateBackgroundCover(1080, 1080, 1080, 1080)
      expect(cover.destX).toBe(0)
      expect(cover.destY).toBe(0)
      expect(cover.destWidth).toBe(1080)
      expect(cover.destHeight).toBe(1080)
    })

    it("crops horizontally when background is wider than canvas", () => {
      // 1920x1080 image onto 1080x1080 canvas
      const cover = calculateBackgroundCover(1080, 1080, 1920, 1080)
      expect(cover.destHeight).toBe(1080)
      expect(cover.destWidth).toBe(1920)
      expect(cover.destX).toBe(-420) // (1080 - 1920) / 2
      expect(cover.destY).toBe(0)
    })

    it("crops vertically when background is taller than canvas", () => {
      // 1080x1920 image onto 1080x1080 canvas
      const cover = calculateBackgroundCover(1080, 1080, 1080, 1920)
      expect(cover.destWidth).toBe(1080)
      expect(cover.destHeight).toBe(1920)
      expect(cover.destX).toBe(0)
      expect(cover.destY).toBe(-420) // (1080 - 1920) / 2
    })

    it("correctly centers landscape 16:9 background (1200x675) onto 1.91:1 banner (1200x628)", () => {
      const cover = calculateBackgroundCover(1200, 628, 1200, 675)
      expect(cover.destWidth).toBe(1200)
      expect(cover.destHeight).toBe(675)
      expect(cover.destX).toBe(0)
      expect(cover.destY).toBe(-23) // Math.round((628 - 675) / 2) = -23
    })

    it("throws AdLayoutError for invalid dimensions", () => {
      expect(() => calculateBackgroundCover(1080, 1080, 0, 500)).toThrow(AdLayoutError)
      expect(() => calculateBackgroundCover(1080, 1080, -100, 500)).toThrow(AdLayoutError)
    })
  })

  describe("3. Aspect Ratio Preservation (fitWithinBox)", () => {
    it("scales wide content to fit bounding box width while preserving aspect ratio", () => {
      const fitted = fitWithinBox(800, 400, 400, 400)
      expect(fitted.width).toBe(400)
      expect(fitted.height).toBe(200)
      expect(fitted.width / fitted.height).toBe(2)
    })

    it("scales tall content to fit bounding box height while preserving aspect ratio", () => {
      const fitted = fitWithinBox(400, 800, 400, 400)
      expect(fitted.width).toBe(200)
      expect(fitted.height).toBe(400)
      expect(fitted.height / fitted.width).toBe(2)
    })

    it("throws AdLayoutError for non-positive dimensions", () => {
      expect(() => fitWithinBox(0, 100, 200, 200)).toThrow(AdLayoutError)
      expect(() => fitWithinBox(100, -50, 200, 200)).toThrow(AdLayoutError)
    })
  })

  describe("4. Layout Generation Across All 4 Formats", () => {
    const formats: AdFormatName[] = ["square", "portrait", "story", "landscape"]

    formats.forEach(format => {
      it(`computes a valid layout for ${format} format`, () => {
        const input: AdCompositionInput = {
          ...baseInput,
          format
        }
        const layout = calculateAdLayout(input, {
          background: { width: 1200, height: 1200 },
          product: { width: 800, height: 800 }
        })

        expect(layout.format).toBe(format)
        expect(layout.dimensions.width).toBeGreaterThan(0)
        expect(layout.dimensions.height).toBeGreaterThan(0)
        expect(layout.elements.background).toBeDefined()
        expect(layout.elements.product).toBeDefined()
        expect(layout.elements.headline).toBeDefined()
        expect(layout.elements.primaryText).toBeDefined()
        expect(layout.elements.ctaButton).toBeDefined()
      })
    })
  })

  describe("5. Story Format Safe Zone Enforcement", () => {
    it("places all critical elements strictly within story safe margins", () => {
      const input: AdCompositionInput = {
        ...baseInput,
        format: "story",
        logoImage: "data:image/png;base64,iVBORw0KGgo=",
        description: "Engineered for pure audiophile clarity.",
        price: "$199",
        offer: "Special Launch Deal"
      }
      const layout = calculateAdLayout(input, {
        background: { width: 1080, height: 1920 },
        product: { width: 800, height: 800 },
        logo: { width: 200, height: 60 }
      })

      const safeTop = 250
      const safeBottom = 1920 - 320 // 1600px

      // 1. Logo must be at or below safeTop
      expect(layout.elements.logo).toBeDefined()
      if (layout.elements.logo) {
        expect(layout.elements.logo.y).toBeGreaterThanOrEqual(safeTop)
      }

      // 2. Headline must be below safeTop
      expect(layout.elements.headline.y).toBeGreaterThanOrEqual(safeTop)

      // 3. CTA button must end at or before safeBottom
      const cta = layout.elements.ctaButton
      expect(cta.y + cta.height).toBeLessThanOrEqual(safeBottom)

      // 4. Badge must end before CTA
      if (layout.elements.badge) {
        expect(layout.elements.badge.y + layout.elements.badge.height).toBeLessThanOrEqual(cta.y)
      }

      // 5. Description must end before badge
      if (layout.elements.description) {
        expect(layout.elements.description.y + layout.elements.description.height).toBeLessThanOrEqual(safeBottom)
      }

      // 6. Primary text must end before description/badge/CTA
      expect(layout.elements.primaryText.y + layout.elements.primaryText.height).toBeLessThanOrEqual(safeBottom)

      // 7. Product must be in safe zone
      const prod = layout.elements.product
      expect(prod.y).toBeGreaterThanOrEqual(safeTop)
      expect(prod.y + prod.height).toBeLessThanOrEqual(safeBottom)
    })
  })

  describe("6. Landscape Format Split-Screen Layout", () => {
    it("places text stack on the left and product on the right", () => {
      const input: AdCompositionInput = {
        ...baseInput,
        format: "landscape",
        description: "Crystal-clear calls anywhere."
      }
      const layout = calculateAdLayout(input, {
        background: { width: 1200, height: 628 },
        product: { width: 600, height: 600 }
      })

      const headline = layout.elements.headline
      const primary = layout.elements.primaryText
      const desc = layout.elements.description
      const cta = layout.elements.ctaButton
      const product = layout.elements.product

      // Copy is aligned on left
      expect(headline.x).toBe(layout.safeMargins.left)
      expect(primary.x).toBe(layout.safeMargins.left)
      expect(desc?.x).toBe(layout.safeMargins.left)
      expect(cta.x).toBe(layout.safeMargins.left)

      // Product is placed to the right of the copy column
      expect(product.x).toBeGreaterThan(headline.x + Math.round(headline.width * 0.9))

      // Scrim is left-to-right gradient
      expect(layout.elements.scrim?.direction).toBe("left-to-right")
    })
  })

  describe("7. Optional Elements (Logo, Price, Offer, Description)", () => {
    it("handles omission of logo cleanly", () => {
      const input: AdCompositionInput = {
        ...baseInput,
        logoImage: undefined
      }
      const layout = calculateAdLayout(input)
      expect(layout.elements.logo).toBeUndefined()
    })

    it("handles inclusion of logo with aspect ratio preserved", () => {
      const input: AdCompositionInput = {
        ...baseInput,
        logoImage: "data:image/png;base64,iVBORw0KGgo="
      }
      const layout = calculateAdLayout(input, {
        logo: { width: 300, height: 100 }
      })
      expect(layout.elements.logo).toBeDefined()
      expect(layout.elements.logo?.aspectRatio).toBe(3)
      expect(layout.elements.logo?.width).toBeLessThanOrEqual(220)
    })

    it("handles price-only badge", () => {
      const input: AdCompositionInput = {
        ...baseInput,
        price: "$49.99"
      }
      const layout = calculateAdLayout(input)
      expect(layout.elements.badge).toBeDefined()
      expect(layout.elements.badge?.text).toBe("$49.99")
    })

    it("handles offer-only badge", () => {
      const input: AdCompositionInput = {
        ...baseInput,
        offer: "Buy 1 Get 1 Free"
      }
      const layout = calculateAdLayout(input)
      expect(layout.elements.badge).toBeDefined()
      expect(layout.elements.badge?.text).toBe("Buy 1 Get 1 Free")
    })

    it("combines price and offer with bullet separator", () => {
      const input: AdCompositionInput = {
        ...baseInput,
        price: "$79",
        offer: "Save 30%"
      }
      const layout = calculateAdLayout(input)
      expect(layout.elements.badge).toBeDefined()
      expect(layout.elements.badge?.text).toBe("$79 • Save 30%")
    })

    it("omits badge when neither price nor offer is provided", () => {
      const input: AdCompositionInput = {
        ...baseInput,
        price: undefined,
        offer: undefined
      }
      const layout = calculateAdLayout(input)
      expect(layout.elements.badge).toBeUndefined()
    })

    it("omits description when not provided", () => {
      const input: AdCompositionInput = {
        ...baseInput,
        description: undefined
      }
      const layout = calculateAdLayout(input)
      expect(layout.elements.description).toBeUndefined()
    })

    it("includes description bounding box across all formats when provided", () => {
      const formats: AdFormatName[] = ["square", "portrait", "story", "landscape"]
      formats.forEach(format => {
        const input: AdCompositionInput = {
          ...baseInput,
          format,
          description: "Exclusive limited-time promotional pricing."
        }
        const layout = calculateAdLayout(input)
        expect(layout.elements.description).toBeDefined()
        expect(layout.elements.description?.width).toBeGreaterThan(0)
        expect(layout.elements.description?.height).toBeGreaterThan(0)
        expect(layout.elements.description?.y).toBeGreaterThanOrEqual(layout.safeMargins.top)
      })
    })
  })

  describe("8. Product Placement Variations (calculateProductPlacement)", () => {
    const availableBox = { x: 60, y: 200, width: 960, height: 600 }
    const fittedProduct = { width: 400, height: 400 }

    it("handles 'center' placement by centering horizontally and vertically", () => {
      const pos = calculateProductPlacement("center", fittedProduct, availableBox, "square")
      expect(pos.x).toBe(60 + Math.round((960 - 400) / 2)) // 340
      expect(pos.y).toBe(200 + Math.round((600 - 400) / 2)) // 300
    })

    it("handles 'bottom' placement by positioning at the lower vertical boundary", () => {
      const pos = calculateProductPlacement("bottom", fittedProduct, availableBox, "square")
      expect(pos.x).toBe(340)
      expect(pos.y).toBe(200 + (600 - 400)) // 400 (lower limit)
    })

    it("handles 'floating' placement by lifting product into upper 25% of slack", () => {
      const pos = calculateProductPlacement("floating", fittedProduct, availableBox, "square")
      expect(pos.x).toBe(340)
      expect(pos.y).toBe(200 + Math.round((600 - 400) * 0.25)) // 250 (elevated)
    })

    it("handles 'right' placement by aligning to the right margin in square format", () => {
      const pos = calculateProductPlacement("right", fittedProduct, availableBox, "square")
      expect(pos.x).toBe(60 + 960 - 400) // 620
      expect(pos.y).toBe(300)
    })

    it("falls back safely to 'center' when placement is undefined", () => {
      const pos = calculateProductPlacement(undefined, fittedProduct, availableBox, "square")
      expect(pos.x).toBe(340)
      expect(pos.y).toBe(300)
    })

    it("preserves safe bounds across all placements in calculateAdLayout", () => {
      const placements: Array<"center" | "right" | "bottom" | "floating"> = [
        "center",
        "right",
        "bottom",
        "floating"
      ]
      placements.forEach(placement => {
        const input: AdCompositionInput = {
          ...baseInput,
          styling: {
            ...baseInput.styling,
            productPlacement: placement
          }
        }
        const layout = calculateAdLayout(input)
        const prod = layout.elements.product
        expect(prod.x).toBeGreaterThanOrEqual(layout.safeMargins.left)
        expect(prod.x + prod.width).toBeLessThanOrEqual(layout.dimensions.width - layout.safeMargins.right)
        expect(prod.y).toBeGreaterThanOrEqual(layout.safeMargins.top)
        expect(prod.y + prod.height).toBeLessThanOrEqual(layout.dimensions.height - layout.safeMargins.bottom)
      })
    })
  })

  describe("9. Canvas Bounds and Collision Avoidance", () => {
    const formats: AdFormatName[] = ["square", "portrait", "story", "landscape"]

    formats.forEach(format => {
      it(`enforces all element bounding boxes remain strictly inside canvas boundaries for ${format}`, () => {
        const input: AdCompositionInput = {
          ...baseInput,
          format,
          logoImage: "data:image/png;base64,iVBORw0KGgo=",
          description: "Detailed product summary text.",
          price: "$99",
          offer: "Limited Edition"
        }
        const layout = calculateAdLayout(input, {
          background: { width: 1200, height: 1200 },
          product: { width: 800, height: 800 },
          logo: { width: 180, height: 50 }
        })

        const { canvas, headline, primaryText, description, ctaButton, product, logo, badge } =
          layout.elements

        const checkBounds = (rect: { x: number; y: number; width: number; height: number }, name: string) => {
          expect(rect.x).toBeGreaterThanOrEqual(0)
          expect(rect.y).toBeGreaterThanOrEqual(0)
          expect(rect.x + rect.width).toBeLessThanOrEqual(canvas.width)
          expect(rect.y + rect.height).toBeLessThanOrEqual(canvas.height)
        }

        checkBounds(headline, "headline")
        checkBounds(primaryText, "primaryText")
        if (description) checkBounds(description, "description")
        checkBounds(ctaButton, "ctaButton")
        checkBounds(product, "product")
        if (logo) checkBounds(logo, "logo")
        if (badge) checkBounds(badge, "badge")
      })
    })
  })

  describe("10. Determinism", () => {
    it("produces identical layouts given identical inputs", () => {
      const input: AdCompositionInput = {
        ...baseInput,
        price: "$120",
        offer: "Cyber Monday Deal",
        description: "Premium warranty included.",
        logoImage: "data:image/png;base64,iVBORw0KGgo="
      }
      const layout1 = calculateAdLayout(input)
      const layout2 = calculateAdLayout(input)

      expect(layout1).toEqual(layout2)
    })
  })

  describe("11. Input Validation with AdCompositionInputSchema", () => {
    it("accepts valid data URLs and blob URLs", () => {
      const valid = AdCompositionInputSchema.safeParse(baseInput)
      expect(valid.success).toBe(true)

      const blobValid = AdCompositionInputSchema.safeParse({
        ...baseInput,
        backgroundImage: "blob:http://localhost:3000/123456",
        productImage: "blob:http://localhost:3000/789012"
      })
      expect(blobValid.success).toBe(true)
    })

    it("rejects non-data/non-blob image sources (e.g. remote HTTP endpoints)", () => {
      const invalid = AdCompositionInputSchema.safeParse({
        ...baseInput,
        backgroundImage: "https://example.com/untrusted.jpg"
      })
      expect(invalid.success).toBe(false)
    })

    it("rejects empty headline or call to action", () => {
      const invalidHeadline = AdCompositionInputSchema.safeParse({
        ...baseInput,
        headline: ""
      })
      expect(invalidHeadline.success).toBe(false)

      const invalidCta = AdCompositionInputSchema.safeParse({
        ...baseInput,
        callToAction: "  "
      })
      expect(invalidCta.success).toBe(false)
    })
  })

  describe("12. Adaptive Text Measurement, Exact Text Preservation & Overflow Prevention", () => {
    // Mock 2D context where text width is calculated based on font size and character length
    const createMockContext = () => {
      const paths: string[] = []
      let currentFont = "normal 16px sans-serif"

      return {
        get font() {
          return currentFont
        },
        set font(f: string) {
          currentFont = f
        },
        measureText: (text: string) => {
          // Parse font size from font string (e.g. "bold 24px sans-serif")
          const match = currentFont.match(/(\d+)px/)
          const size = match ? parseInt(match[1], 10) : 16
          return {
            width: text.length * (size * 0.55)
          } as TextMetrics
        },
        beginPath: () => paths.push("beginPath"),
        roundRect: jest.fn((x, y, w, h, r) => paths.push(`roundRect:${x},${y},${w},${h},${r}`)),
        moveTo: (x: number, y: number) => paths.push(`moveTo:${x},${y}`),
        lineTo: (x: number, y: number) => paths.push(`lineTo:${x},${y}`),
        quadraticCurveTo: (cpx: number, cpy: number, x: number, y: number) =>
          paths.push(`quad:${cpx},${cpy},${x},${y}`),
        closePath: () => paths.push("closePath"),
        paths
      }
    }

    it("wraps words into lines without dropping or truncating any text", () => {
      const mockCtx = createMockContext() as unknown as CanvasRenderingContext2D
      mockCtx.font = "bold 20px sans-serif"
      const text = "Experience premium active noise cancellation with 40-hour battery life"
      const lines = wrapTextLines(mockCtx, text, 200)

      expect(lines.length).toBeGreaterThan(1)
      // All words from original text must be preserved
      const reconstructed = lines.join(" ")
      expect(reconstructed).toBe(text)
    })

    it("fits standard headline at preferred font size without reduction", () => {
      const mockCtx = createMockContext() as unknown as CanvasRenderingContext2D
      const headline = "Unleash Pure Sound"
      const fontTemplate = (size: number) => `bold ${size}px sans-serif`

      const fit = fitTextToBox(mockCtx, headline, 600, 150, 2, 48, 28, fontTemplate, "Headline")
      expect(fit.fontSize).toBe(48)
      expect(fit.lines.join(" ")).toBe(headline)
    })

    it("adaptively reduces headline font size when text is longer", () => {
      const mockCtx = createMockContext() as unknown as CanvasRenderingContext2D
      const headline = "Experience Revolutionary Sound Engineered For Everyone"
      const fontTemplate = (size: number) => `bold ${size}px sans-serif`

      // At 48px, this headline is too wide for 2 lines of 500px. It must adapt downwards.
      const fit = fitTextToBox(mockCtx, headline, 500, 120, 2, 48, 26, fontTemplate, "Headline")
      expect(fit.fontSize).toBeLessThan(48)
      expect(fit.fontSize).toBeGreaterThanOrEqual(26)
      // Exact headline text must be 100% preserved
      expect(fit.lines.join(" ")).toBe(headline)
    })

    it("throws a descriptive TEXT_OVERFLOW error when headline cannot fit even at minimum font size", () => {
      const mockCtx = createMockContext() as unknown as CanvasRenderingContext2D
      const impossibleHeadline =
        "This is an absurdly long headline that cannot possibly fit within two lines of small space even at minimum font size"
      const fontTemplate = (size: number) => `bold ${size}px sans-serif`

      expect(() => {
        fitTextToBox(mockCtx, impossibleHeadline, 200, 50, 2, 44, 28, fontTemplate, "Headline")
      }).toThrow(AdCompositionError)

      try {
        fitTextToBox(mockCtx, impossibleHeadline, 200, 50, 2, 44, 28, fontTemplate, "Headline")
      } catch (err: any) {
        expect(err.code).toBe("TEXT_OVERFLOW")
        expect(err.message).toContain("Headline")
        expect(err.message).toContain("cannot fit within allowed space")
      }
    })

    it("adaptively reduces primary text font size to preserve complete copy", () => {
      const mockCtx = createMockContext() as unknown as CanvasRenderingContext2D
      const copy =
        "Our flagship noise cancelling wireless headphones feature ultra-soft memory foam ear cushions, 40-hour playback, and fast USB-C charging."
      const fontTemplate = (size: number) => `500 ${size}px sans-serif`

      const fit = fitTextToBox(mockCtx, copy, 500, 100, 3, 24, 15, fontTemplate, "Primary Text")
      expect(fit.fontSize).toBeLessThanOrEqual(24)
      expect(fit.fontSize).toBeGreaterThanOrEqual(15)
      expect(fit.lines.join(" ")).toBe(copy)
    })

    it("throws a descriptive TEXT_OVERFLOW error when primary text exceeds bounds", () => {
      const mockCtx = createMockContext() as unknown as CanvasRenderingContext2D
      const hugeCopy = "Word ".repeat(150)
      const fontTemplate = (size: number) => `500 ${size}px sans-serif`

      expect(() => {
        fitTextToBox(mockCtx, hugeCopy, 300, 60, 2, 22, 16, fontTemplate, "Primary Text")
      }).toThrow(AdCompositionError)
    })

    it("fits standard CTA at preferred font size", () => {
      const mockCtx = createMockContext() as unknown as CanvasRenderingContext2D
      const fontTemplate = (size: number) => `bold ${size}px sans-serif`
      const size = fitSingleLineText(mockCtx, "Shop Now", 200, 22, 13, fontTemplate, "Call to Action")
      expect(size).toBe(22)
    })

    it("adaptively reduces CTA font size when text is longer", () => {
      const mockCtx = createMockContext() as unknown as CanvasRenderingContext2D
      const fontTemplate = (size: number) => `bold ${size}px sans-serif`
      // "Get Started With Premium Today" is ~30 chars. At 22px it is ~363px. Must step down to fit inside 240px.
      const size = fitSingleLineText(
        mockCtx,
        "Get Started With Premium Today",
        240,
        22,
        13,
        fontTemplate,
        "Call to Action"
      )
      expect(size).toBeLessThan(22)
      expect(size).toBeGreaterThanOrEqual(13)
    })

    it("throws BUTTON_TEXT_OVERFLOW when CTA text cannot fit inside button width", () => {
      const mockCtx = createMockContext() as unknown as CanvasRenderingContext2D
      const fontTemplate = (size: number) => `bold ${size}px sans-serif`
      const absurdCta = "Click Here Immediately To Claim Your Ultra Super Discount Today"

      expect(() => {
        fitSingleLineText(mockCtx, absurdCta, 150, 20, 13, fontTemplate, "Call to Action")
      }).toThrow(AdCompositionError)

      try {
        fitSingleLineText(mockCtx, absurdCta, 150, 20, 13, fontTemplate, "Call to Action")
      } catch (err: any) {
        expect(err.code).toBe("BUTTON_TEXT_OVERFLOW")
        expect(err.message).toContain("Call to Action")
      }
    })

    it("adaptively scales price/offer badge text and throws when it cannot fit", () => {
      const mockCtx = createMockContext() as unknown as CanvasRenderingContext2D
      const fontTemplate = (size: number) => `bold ${size}px sans-serif`
      const badgeText = "$99 • Special Introductory Offer"

      const size = fitSingleLineText(mockCtx, badgeText, 250, 19, 12, fontTemplate, "Badge")
      expect(size).toBeLessThanOrEqual(19)
      expect(size).toBeGreaterThanOrEqual(12)

      const hugeBadge = "$999 • Very Long Promotional Campaign Text That Cannot Fit In Any Pill"
      expect(() => {
        fitSingleLineText(mockCtx, hugeBadge, 120, 19, 12, fontTemplate, "Badge")
      }).toThrow(AdCompositionError)
    })

    it("draws rounded rectangle using native roundRect and quadratic fallback", () => {
      const mockCtx = createMockContext()
      drawRoundedRect(mockCtx as unknown as CanvasRenderingContext2D, 10, 20, 100, 50, 8)
      expect(mockCtx.roundRect).toHaveBeenCalledWith(10, 20, 100, 50, 8)

      ;(mockCtx as any).roundRect = undefined
      drawRoundedRect(mockCtx as unknown as CanvasRenderingContext2D, 10, 20, 100, 50, 8)
      expect(mockCtx.paths).toContain("beginPath")
      expect(mockCtx.paths).toContain("closePath")
      expect(mockCtx.paths.some(p => p.startsWith("quad:"))).toBe(true)
    })
  })

  describe("13. Checkpoint 4.1 — Customizable Layout, Placement, Appearance & Canvas Export", () => {
    it("supports top textPlacement on square/story and right split-screen flip on landscape while keeping bounds valid", () => {
      const squareTop = calculateAdLayout({
        ...baseInput,
        format: "square",
        description: "Crisp acoustic isolation",
        styling: {
          ...baseInput.styling,
          textPlacement: "top",
          spacing: "compact"
        }
      })

      expect(squareTop.elements.scrim?.direction).toBe("top-to-bottom")
      expect(squareTop.elements.primaryText.y).toBeGreaterThan(
        squareTop.elements.headline.y + squareTop.elements.headline.height
      )
      expect(squareTop.elements.product.y).toBeGreaterThan(
        squareTop.elements.primaryText.y
      )

      const landscapeRight = calculateAdLayout({
        ...baseInput,
        format: "landscape",
        description: "Crisp acoustic isolation",
        styling: {
          ...baseInput.styling,
          textPlacement: "right"
        }
      })

      expect(landscapeRight.elements.scrim?.direction).toBe("right-to-left")
      expect(landscapeRight.elements.headline.align).toBe("right")
      expect(landscapeRight.elements.headline.x).toBeGreaterThan(
        landscapeRight.elements.product.x + landscapeRight.elements.product.width
      )
    })

    it("applies custom textAlign, fontScale, productScale, colors, badgeText, and visibility toggles cleanly", () => {
      const layout = calculateAdLayout(
        {
          ...baseInput,
          format: "portrait",
          logoImage: "data:image/png;base64,iVBORw0KGgo=",
          badgeText: "FLASH DEAL 25% OFF",
          description: "Rich spatial audio profile.",
          styling: {
            textPlacement: "bottom",
            productPlacement: "floating",
            textAlign: "center",
            productScale: 0.7,
            fontScale: 1.1,
            spacing: "relaxed",
            primaryColor: "#1E293B",
            accentColor: "#2563EB",
            textColor: "dark",
            customTextColor: "#FACC15",
            ctaTextColor: "#111827",
            overlayOpacity: 0.5,
            backgroundColor: "#0F172A",
            useSolidBackground: true,
            showLogo: false,
            showBadge: true,
            showDescription: false
          }
        },
        {
          background: { width: 1080, height: 1350 },
          product: { width: 800, height: 800 }
        }
      )

      expect(layout.elements.logo).toBeUndefined()
      expect(layout.elements.description).toBeUndefined()
      expect(layout.elements.badge?.text).toBe("FLASH DEAL 25% OFF")
      expect(layout.elements.badge?.backgroundColor).toBe("#2563EB")
      expect(layout.elements.badge?.textColor).toBe("#111827")
      expect(layout.elements.ctaButton.backgroundColor).toBe("#2563EB")
      expect(layout.elements.ctaButton.textColor).toBe("#111827")
      expect(layout.elements.headline.color).toBe("#FACC15")
      expect(layout.elements.headline.align).toBe("center")
      expect(layout.elements.headline.fontSize).toBe(57) // Math.round(52 * 1.1)
      expect(layout.elements.scrim?.color).toBe("#1E293B")
      expect(layout.elements.scrim?.opacity).toBe(0.5)
      expect(layout.elements.background.fillColor).toBe("#0F172A")
      expect(layout.elements.background.useSolidBackground).toBe(true)

      const unscaled = calculateAdLayout(
        {
          ...baseInput,
          format: "portrait"
        },
        {
          background: { width: 1080, height: 1350 },
          product: { width: 800, height: 800 }
        }
      )
      expect(layout.elements.product.width).toBeLessThan(
        unscaled.elements.product.width
      )
    })

    it("accepts optional productImage while still rejecting invalid remote productImage URLs", () => {
      const { productImage: _omitted, ...withoutProduct } = baseInput
      const okResult = AdCompositionInputSchema.safeParse(withoutProduct)
      expect(okResult.success).toBe(true)

      const badProductResult = AdCompositionInputSchema.safeParse({
        ...baseInput,
        productImage: "https://example.com/product.png"
      })
      expect(badProductResult.success).toBe(false)
    })

    it("renders edited text, right-aligned coordinates, solid backdrop, and exports edited blob via renderAdComposition", async () => {
      const originalImage = global.Image
      const fillTextCalls: Array<{ text: string; x: number; fillStyle: string }> = []
      const fillRectCalls: Array<{ w: number; h: number; fillStyle: any }> = []
      const gradients: Array<{ stops: Array<[number, string]> }> = []

      class MockImage {
        crossOrigin = ""
        naturalWidth = 1080
        naturalHeight = 1080
        width = 1080
        height = 1080
        onload: (() => void) | null = null
        onerror: (() => void) | null = null
        private _src = ""
        set src(val: string) {
          this._src = val
          setTimeout(() => this.onload?.(), 0)
        }
        get src() {
          return this._src
        }
      }
      global.Image = MockImage as any

      let fontNow = "normal 16px sans-serif"
      let fillStyleNow: any = "#000000"
      let textAlignNow = "left"
      const mockCtx = {
        get font() {
          return fontNow
        },
        set font(val: string) {
          fontNow = val
        },
        get fillStyle() {
          return fillStyleNow
        },
        set fillStyle(val: any) {
          fillStyleNow = val
        },
        get textAlign() {
          return textAlignNow
        },
        set textAlign(val: string) {
          textAlignNow = val
        },
        imageSmoothingEnabled: false,
        imageSmoothingQuality: "low",
        textBaseline: "top",
        shadowColor: "",
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: 0,
        save: jest.fn(),
        restore: jest.fn(),
        beginPath: jest.fn(),
        roundRect: jest.fn(),
        fill: jest.fn(),
        drawImage: jest.fn(),
        fillRect: jest.fn((_x: number, _y: number, w: number, h: number) => {
          fillRectCalls.push({ w, h, fillStyle: fillStyleNow })
        }),
        fillText: jest.fn((text: string, x: number) => {
          fillTextCalls.push({
            text,
            x,
            fillStyle: String(fillStyleNow)
          })
        }),
        measureText: (text: string) => ({ width: text.length * 10 }),
        createLinearGradient: () => {
          const stops: Array<[number, string]> = []
          const grad = {
            addColorStop: (offset: number, color: string) => {
              stops.push([offset, color])
            }
          }
          gradients.push({ stops })
          return grad
        }
      }

      const mockCanvas = {
        width: 0,
        height: 0,
        getContext: jest.fn(() => mockCtx),
        toBlob: (cb: (b: Blob | null) => void, mime: string) => {
          cb(new Blob(["edited-ad-bytes"], { type: mime }))
        }
      } as unknown as HTMLCanvasElement

      try {
        const result = await renderAdComposition(
          {
            ...baseInput,
            headline: "Edited Final Headline",
            primaryText: "Edited body messaging ready for campaign launch.",
            callToAction: "Buy Today",
            badgeText: "EDITED 30% OFF",
            styling: {
              textPlacement: "right",
              productPlacement: "center",
              textAlign: "right",
              primaryColor: "#112233",
              accentColor: "#16A34A",
              textColor: "light",
              customTextColor: "#FDE047",
              ctaTextColor: "#FFFFFF",
              overlayOpacity: 0.6,
              backgroundColor: "#090D16",
              useSolidBackground: true
            },
            outputFormat: "webp",
            quality: 0.88
          },
          mockCanvas
        )

        expect(result.dimensions).toEqual({ width: 1080, height: 1080 })
        expect(result.mimeType).toBe("image/webp")
        expect(result.blob.size).toBeGreaterThan(0)

        // Solid background painted across entire canvas without drawing background image
        expect(fillRectCalls.some(r => r.fillStyle === "#090D16" && r.w === 1080 && r.h === 1080)).toBe(true)
        // Only product image drawn (background skipped due to useSolidBackground)
        expect(mockCtx.drawImage).toHaveBeenCalledTimes(1)
        // Scrim tinted with primaryColor (#112233 -> rgb(17, 34, 51)) and custom opacity 0.6
        expect(gradients[0]?.stops[0]?.[1]).toBe("rgba(17, 34, 51, 0.6)")
        // Right-aligned headline placed at right edge (60 + 960 = 1020)
        const hlDraw = fillTextCalls.find(c => c.text.includes("Edited Final"))
        expect(hlDraw?.x).toBe(1020)
        expect(hlDraw?.fillStyle).toBe("#FDE047")
        // Edited CTA & badge drawn
        expect(fillTextCalls.some(c => c.text === "Buy Today")).toBe(true)
        expect(fillTextCalls.some(c => c.text === "EDITED 30% OFF")).toBe(true)
      } finally {
        global.Image = originalImage
      }
    })
  })

  describe("14. Phase 5.1 — Typography Scale & Bounded Region Geometry", () => {
    const formats: AdFormatName[] = ["square", "portrait", "story", "landscape"]

    it("preserves default scale geometry on square/portrait and scales text-region heights proportionally through fontScale 1.25", () => {
      for (const format of formats) {
        const atDefault = calculateAdLayout({
          ...baseInput,
          format,
          description: "Acoustic precision engineered for all-day comfort.",
          styling: {
            ...baseInput.styling,
            fontScale: 1
          }
        })
        const atHigh = calculateAdLayout({
          ...baseInput,
          format,
          description: "Acoustic precision engineered for all-day comfort.",
          styling: {
            ...baseInput.styling,
            fontScale: 1.2
          }
        })
        const atMax = calculateAdLayout({
          ...baseInput,
          format,
          description: "Acoustic precision engineered for all-day comfort.",
          styling: {
            ...baseInput.styling,
            fontScale: 1.25
          }
        })

        expect(atMax.elements.headline.fontSize).toBeGreaterThan(
          atHigh.elements.headline.fontSize
        )
        expect(atHigh.elements.headline.fontSize).toBeGreaterThan(
          atDefault.elements.headline.fontSize
        )

        expect(atMax.elements.headline.height).toBeGreaterThan(
          atDefault.elements.headline.height
        )
        expect(atMax.elements.primaryText.height).toBeGreaterThan(
          atDefault.elements.primaryText.height
        )
        expect(atMax.elements.description!.height).toBeGreaterThan(
          atDefault.elements.description!.height
        )
      }

      const squareDefault = calculateAdLayout({
        ...baseInput,
        format: "square",
        styling: { ...baseInput.styling, fontScale: 1 }
      })
      expect(squareDefault.elements.headline.height).toBe(120)

      const portraitDefault = calculateAdLayout({
        ...baseInput,
        format: "portrait",
        styling: { ...baseInput.styling, fontScale: 1 }
      })
      expect(portraitDefault.elements.headline.height).toBe(130)
    })

    it("keeps all regions within safe margins and collision-free across all formats at max fontScale, relaxed spacing, logo, description, and badge", () => {
      for (const format of formats) {
        const layout = calculateAdLayout(
          {
            ...baseInput,
            format,
            logoImage: "data:image/png;base64,iVBORw0KGgo=",
            description: "Studio-grade drivers with adaptive hybrid cancellation.",
            price: "$199",
            offer: "Launch Deal",
            styling: {
              ...baseInput.styling,
              fontScale: 1.25,
              spacing: "relaxed"
            }
          },
          {
            background: { width: 1200, height: 1200 },
            product: { width: 800, height: 800 },
            logo: { width: 200, height: 70 }
          }
        )

        const { safeMargins, dimensions } = layout
        const minX = safeMargins.left
        const maxX = dimensions.width - safeMargins.right
        const minY = safeMargins.top
        const maxY = dimensions.height - safeMargins.bottom

        const elements = [
          layout.elements.logo,
          layout.elements.headline,
          layout.elements.primaryText,
          layout.elements.description,
          layout.elements.product,
          layout.elements.badge,
          layout.elements.ctaButton
        ].filter(Boolean) as Array<{
          x: number
          y: number
          width: number
          height: number
        }>

        for (const el of elements) {
          expect(el.x).toBeGreaterThanOrEqual(minX)
          expect(el.y).toBeGreaterThanOrEqual(minY)
          expect(el.x + el.width).toBeLessThanOrEqual(maxX)
          expect(el.y + el.height).toBeLessThanOrEqual(maxY)
        }

        for (let i = 0; i < elements.length; i++) {
          for (let j = i + 1; j < elements.length; j++) {
            const a = elements[i]
            const b = elements[j]
            const overlapX = a.x < b.x + b.width && a.x + a.width > b.x
            const overlapY = a.y < b.y + b.height && a.y + a.height > b.y
            expect(overlapX && overlapY).toBe(false)
          }
        }
      }
    })

    it("lets multi-line scaled headlines and primary text render at preferred fontScale in Canvas without TEXT_OVERFLOW", async () => {
      const originalImage = global.Image
      class MockImage {
        crossOrigin = ""
        naturalWidth = 1200
        naturalHeight = 1200
        width = 1200
        height = 1200
        onload: (() => void) | null = null
        onerror: (() => void) | null = null
        set src(_val: string) {
          setTimeout(() => this.onload?.(), 0)
        }
      }
      global.Image = MockImage as any

      let fontNow = "normal 16px sans-serif"
      let renderedDraws: Array<{ text: string; font: string }> = []
      const mockCtx = {
        get font() {
          return fontNow
        },
        set font(val: string) {
          fontNow = val
        },
        imageSmoothingEnabled: true,
        imageSmoothingQuality: "high",
        fillStyle: "#000000",
        textAlign: "left",
        textBaseline: "top",
        shadowColor: "",
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: 0,
        save: jest.fn(),
        restore: jest.fn(),
        beginPath: jest.fn(),
        roundRect: jest.fn(),
        fill: jest.fn(),
        drawImage: jest.fn(),
        fillRect: jest.fn(),
        fillText: jest.fn((text: string) => {
          renderedDraws.push({ text, font: fontNow })
        }),
        measureText: (text: string) => {
          const match = fontNow.match(/(\d+)px/)
          const size = match ? parseInt(match[1], 10) : 16
          return { width: text.length * (size * 0.5) } as TextMetrics
        },
        createLinearGradient: () => ({ addColorStop: jest.fn() }),
        createRadialGradient: () => ({ addColorStop: jest.fn() })
      }
      const mockCanvas = {
        width: 0,
        height: 0,
        getContext: jest.fn(() => mockCtx)
      } as unknown as HTMLCanvasElement

      try {
        for (const format of formats) {
          renderedDraws = []
          const rendered = await renderAdCompositionToCanvas(
            {
              ...baseInput,
              format,
              headline: "Pure Wireless Sound Engineered Today",
              primaryText:
                "Crafted with adaptive acoustic drivers for studio-grade clarity everywhere you listen.",
              description: "40h battery and USB-C fast charging.",
              styling: {
                ...baseInput.styling,
                fontScale: 1.25
              }
            },
            mockCanvas
          )

          const expectedHeadlinePx = rendered.layout.elements.headline.fontSize
          const expectedPrimaryPx = rendered.layout.elements.primaryText.fontSize
          const headlineDraws = renderedDraws.filter(
            d => d.font.startsWith("bold ") && d.font.includes(`${expectedHeadlinePx}px`)
          )
          expect(headlineDraws.length).toBeGreaterThanOrEqual(2)
          expect(headlineDraws.map(d => d.text).join(" ")).toBe(
            "Pure Wireless Sound Engineered Today"
          )

          const primaryDraws = renderedDraws.filter(d =>
            d.font.startsWith(`500 ${expectedPrimaryPx}px`)
          )
          expect(primaryDraws.length).toBeGreaterThanOrEqual(2)
        }

        // Constrained landscape (logo + relaxed + description + badge + fontScale 1.25) completes without TEXT_OVERFLOW
        renderedDraws = []
        const constrained = await renderAdCompositionToCanvas(
          {
            ...baseInput,
            format: "landscape",
            logoImage: "data:image/png;base64,iVBORw0KGgo=",
            headline: "Pure Wireless Sound Today",
            primaryText: "Adaptive noise cancellation with studio audio clarity.",
            description: "40h battery and fast USB-C charge.",
            badgeText: "$199 • SAVE 20%",
            styling: {
              ...baseInput.styling,
              spacing: "relaxed",
              fontScale: 1.25
            }
          },
          mockCanvas
        )
        expect(renderedDraws.some(d => d.text.includes("Pure Wireless"))).toBe(true)
        expect(
          constrained.layout.elements.badge!.y + constrained.layout.elements.badge!.height
        ).toBeLessThan(constrained.layout.elements.ctaButton.y)
      } finally {
        global.Image = originalImage
      }
    })
  })

  describe("15. Phase 5.1 — Headline Legibility & Scrim Protection", () => {
    const verticalFormats: AdFormatName[] = ["square", "portrait", "story"]

    it("covers both top headline and bottom copy inside scrim bounds under default, bottom, and center placements", () => {
      const placements: Array<"bottom" | "center"> = ["bottom", "center"]

      for (const format of verticalFormats) {
        // Undefined styling -> defaults to bottom
        const defaultLayout = calculateAdLayout({
          ...baseInput,
          format,
          description: "Balanced studio acoustics."
        })
        const defaultScrim = defaultLayout.elements.scrim!
        expect(defaultScrim.direction).toBe("bottom-to-top")
        expect(defaultScrim.y).toBeLessThanOrEqual(defaultLayout.elements.headline.y)
        expect(defaultScrim.y + defaultScrim.height).toBeGreaterThanOrEqual(
          defaultLayout.elements.headline.y + defaultLayout.elements.headline.height
        )
        expect(defaultScrim.y + defaultScrim.height).toBeGreaterThanOrEqual(
          defaultLayout.elements.primaryText.y + defaultLayout.elements.primaryText.height
        )
        expect(
          defaultLayout.elements.headline.y + defaultLayout.elements.headline.height
        ).toBeLessThan(defaultLayout.elements.product.y)

        for (const textPlacement of placements) {
          const layout = calculateAdLayout({
            ...baseInput,
            format,
            description: "Balanced studio acoustics.",
            styling: {
              ...baseInput.styling,
              textPlacement
            }
          })
          const scrim = layout.elements.scrim!
          expect(scrim.direction).toBe("bottom-to-top")
          expect(scrim.y).toBeLessThanOrEqual(layout.elements.headline.y)
          expect(scrim.y + scrim.height).toBeGreaterThanOrEqual(
            layout.elements.headline.y + layout.elements.headline.height
          )
          expect(scrim.y + scrim.height).toBeGreaterThanOrEqual(
            layout.elements.primaryText.y + layout.elements.primaryText.height
          )
        }
      }
    })

    it("extends top-to-bottom scrim cleanly past headline, primaryText, and description in top placement", () => {
      for (const format of verticalFormats) {
        const layout = calculateAdLayout({
          ...baseInput,
          format,
          logoImage: "data:image/png;base64,iVBORw0KGgo=",
          description: "Top-stacked copy readability check.",
          styling: {
            ...baseInput.styling,
            textPlacement: "top",
            fontScale: 1.2
          }
        })

        const scrim = layout.elements.scrim!
        const desc = layout.elements.description!
        expect(scrim.direction).toBe("top-to-bottom")
        expect(scrim.y).toBe(0)
        expect(scrim.height).toBeGreaterThanOrEqual(desc.y + desc.height)
        expect(layout.elements.headline.y).toBeGreaterThanOrEqual(scrim.y)
      }
    })

    it("keeps landscape side scrim protecting the full copy column across bottom, center, and right placements", () => {
      for (const textPlacement of ["bottom", "center", "right"] as const) {
        const layout = calculateAdLayout({
          ...baseInput,
          format: "landscape",
          description: "Landscape split-screen protection check.",
          styling: {
            ...baseInput.styling,
            textPlacement
          }
        })
        const scrim = layout.elements.scrim!
        const hl = layout.elements.headline
        expect(scrim.direction).toBe(
          textPlacement === "right" ? "right-to-left" : "left-to-right"
        )
        expect(scrim.y).toBe(0)
        expect(scrim.height).toBe(layout.dimensions.height)
        expect(hl.x).toBeGreaterThanOrEqual(scrim.x)
        expect(hl.x + hl.width).toBeLessThanOrEqual(scrim.x + scrim.width)
      }
    })

    it("renders single-gradient dual-edge scrim stops that darken top headline & bottom copy while keeping middle transparent", async () => {
      const originalImage = global.Image
      class MockImage {
        crossOrigin = ""
        naturalWidth = 1080
        naturalHeight = 1920
        width = 1080
        height = 1920
        onload: (() => void) | null = null
        onerror: (() => void) | null = null
        set src(_val: string) {
          setTimeout(() => this.onload?.(), 0)
        }
      }
      global.Image = MockImage as any

      let capturedLinearCalls: Array<{
        coords: [number, number, number, number]
        stops: Array<[number, string]>
      }> = []

      const makeMockCanvas = () => {
        let fontNow = "normal 16px sans-serif"
        const mockCtx = {
          get font() {
            return fontNow
          },
          set font(val: string) {
            fontNow = val
          },
          imageSmoothingEnabled: true,
          imageSmoothingQuality: "high",
          fillStyle: "#000000",
          textAlign: "left",
          textBaseline: "top",
          shadowColor: "",
          shadowBlur: 0,
          shadowOffsetX: 0,
          shadowOffsetY: 0,
          save: jest.fn(),
          restore: jest.fn(),
          beginPath: jest.fn(),
          roundRect: jest.fn(),
          fill: jest.fn(),
          drawImage: jest.fn(),
          fillRect: jest.fn(),
          fillText: jest.fn(),
          measureText: (text: string) => ({ width: text.length * 10 }),
          createLinearGradient: (x0: number, y0: number, x1: number, y1: number) => {
            const stops: Array<[number, string]> = []
            capturedLinearCalls.push({ coords: [x0, y0, x1, y1], stops })
            return {
              addColorStop: (offset: number, color: string) => {
                stops.push([offset, color])
              }
            }
          }
        }
        return {
          width: 0,
          height: 0,
          getContext: jest.fn(() => mockCtx)
        } as unknown as HTMLCanvasElement
      }

      try {
        for (const format of verticalFormats) {
          capturedLinearCalls = []
          const mockCanvas = makeMockCanvas()
          await renderAdCompositionToCanvas(
            {
              ...baseInput,
              format,
              styling: {
                ...baseInput.styling,
                textPlacement: "bottom",
                overlayOpacity: 0.8
              }
            },
            mockCanvas
          )

          // Uses a single gradient call rather than stacking extra scrim rectangles
          expect(capturedLinearCalls).toHaveLength(1)
          const { stops } = capturedLinearCalls[0]
          // Bottom stop & top stops carry non-zero opacity while middle product region has 0 opacity stops
          expect(stops[0][0]).toBe(0)
          expect(stops[0][1]).toBe("rgba(0, 0, 0, 0.8)")
          const zeroStops = stops.filter(([, color]) => color.endsWith(", 0)"))
          expect(zeroStops.length).toBeGreaterThanOrEqual(2)
          const topStop = stops[stops.length - 1]
          expect(topStop[0]).toBe(1)
          expect(topStop[1]).not.toBe("rgba(0, 0, 0, 0)")

          // Stops are strictly ordered within [0, 1]
          for (let i = 1; i < stops.length; i++) {
            expect(stops[i][0]).toBeGreaterThanOrEqual(stops[i - 1][0])
          }
        }

        // overlayOpacity: 0 skips scrim rendering completely
        capturedLinearCalls = []
        await renderAdCompositionToCanvas(
          {
            ...baseInput,
            format: "square",
            styling: {
              ...baseInput.styling,
              overlayOpacity: 0
            }
          },
          makeMockCanvas()
        )
        expect(capturedLinearCalls).toHaveLength(0)
      } finally {
        global.Image = originalImage
      }
    })
  })

  describe("16. Phase 5.2 — Long Text Wrapping, CJK Tokens, CTA & Badge Overflow Integrity", () => {
    const allFormats: AdFormatName[] = ["square", "portrait", "story", "landscape"]

    const createWidthAwareMockCtx = (fontFactor = 0.55, wideFactor = 1.02) => {
      let fontNow = "normal 16px sans-serif"
      const drawCalls: Array<{
        text: string
        x: number
        y: number
        font: string
        textAlign: string
        textBaseline: string
      }> = []

      const measureWidth = (text: string, size: number) => {
        let total = 0
        for (const ch of text) {
          if (/[\u3000-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch)) {
            total += size * wideFactor
          } else {
            total += size * fontFactor
          }
        }
        return total
      }

      const ctx = {
        get font() {
          return fontNow
        },
        set font(val: string) {
          fontNow = val
        },
        imageSmoothingEnabled: true,
        imageSmoothingQuality: "high",
        fillStyle: "#000000",
        textAlign: "left",
        textBaseline: "top",
        shadowColor: "",
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: 0,
        save: jest.fn(),
        restore: jest.fn(),
        beginPath: jest.fn(),
        roundRect: jest.fn(),
        fill: jest.fn(),
        drawImage: jest.fn(),
        fillRect: jest.fn(),
        fillText: jest.fn((text: string, x: number, y: number) => {
          drawCalls.push({
            text,
            x,
            y,
            font: fontNow,
            textAlign: ctx.textAlign,
            textBaseline: ctx.textBaseline
          })
        }),
        measureText: (text: string) => {
          const match = fontNow.match(/(\d+)px/)
          const size = match ? parseInt(match[1], 10) : 16
          return { width: measureWidth(text, size) } as TextMetrics
        },
        createLinearGradient: () => ({ addColorStop: jest.fn() }),
        createRadialGradient: () => ({ addColorStop: jest.fn() })
      }

      return { ctx, drawCalls, measureWidth }
    }

    it("wraps long unbroken URLs, CJK text without spaces, and surrogate emojis safely inside maxWidth", () => {
      const { ctx } = createWidthAwareMockCtx()
      const typedCtx = ctx as unknown as CanvasRenderingContext2D
      typedCtx.font = "bold 20px sans-serif"

      const unbrokenUrl =
        "https://shop.adcraft-audio.example.com/collections/wireless-studio-anc-2026"
      const urlLines = wrapTextLines(typedCtx, unbrokenUrl, 220)
      expect(urlLines.length).toBeGreaterThan(2)
      expect(urlLines.join("")).toBe(unbrokenUrl)
      for (const line of urlLines) {
        expect(typedCtx.measureText(line).width).toBeLessThanOrEqual(220)
      }

      const cjkCopy = "次世代ワイヤレスヘッドホン期間限定特別セール開催中今すぐチェック"
      const cjkLines = wrapTextLines(typedCtx, cjkCopy, 180)
      expect(cjkLines.length).toBeGreaterThan(1)
      expect(cjkLines.join("")).toBe(cjkCopy)
      for (const line of cjkLines) {
        expect(typedCtx.measureText(line).width).toBeLessThanOrEqual(180)
      }

      const emojiToken = "🎵🚀✨".repeat(8)
      const emojiLines = wrapTextLines(typedCtx, emojiToken, 90)
      expect(emojiLines.join("")).toBe(emojiToken)
      expect(emojiLines.some(l => l.includes("\uFFFD"))).toBe(false)
    })

    it("expands CTA width and wraps long or CJK CTAs across all formats without BUTTON_TEXT_OVERFLOW", async () => {
      const originalImage = global.Image
      class MockImage {
        crossOrigin = ""
        naturalWidth = 1200
        naturalHeight = 1200
        width = 1200
        height = 1200
        onload: (() => void) | null = null
        onerror: (() => void) | null = null
        set src(_val: string) {
          setTimeout(() => this.onload?.(), 0)
        }
      }
      global.Image = MockImage as any

      const ctas = [
        "Claim Your Exclusive Limited-Time Founder Discount Right Now",
        "今すぐ限定ワイヤレスヘッドホン特別キャンペーンをチェックする"
      ]

      try {
        for (const format of allFormats) {
          for (const callToAction of ctas) {
            const { ctx, drawCalls, measureWidth } = createWidthAwareMockCtx()
            const mockCanvas = {
              width: 0,
              height: 0,
              getContext: jest.fn(() => ctx)
            } as unknown as HTMLCanvasElement

            const rendered = await renderAdCompositionToCanvas(
              {
                ...baseInput,
                format,
                callToAction,
                styling: {
                  ...baseInput.styling,
                  fontScale: 1.25
                }
              },
              mockCanvas
            )

            const cta = rendered.layout.elements.ctaButton
            expect(cta.x).toBeGreaterThanOrEqual(rendered.layout.safeMargins.left)
            expect(cta.x + cta.width).toBeLessThanOrEqual(
              rendered.layout.dimensions.width - rendered.layout.safeMargins.right
            )
            expect(cta.y + cta.height).toBeLessThanOrEqual(
              rendered.layout.dimensions.height - rendered.layout.safeMargins.bottom
            )

            const ctaTextDraws = drawCalls.filter(
              d =>
                Math.abs(d.x - (cta.x + cta.width / 2)) <= 1 &&
                callToAction.includes(d.text.trim())
            )
            expect(ctaTextDraws.length).toBeGreaterThanOrEqual(1)
            expect(ctaTextDraws.map(d => d.text).join("").replace(/\s+/g, "")).toBe(
              callToAction.replace(/\s+/g, "")
            )
            for (const draw of ctaTextDraws) {
              const sizeMatch = draw.font.match(/(\d+)px/)
              const drawnSize = sizeMatch ? parseInt(sizeMatch[1], 10) : 16
              expect(measureWidth(draw.text, drawnSize)).toBeLessThanOrEqual(
                cta.width - 16
              )
              expect(draw.y).toBeGreaterThanOrEqual(cta.y)
              expect(draw.y).toBeLessThanOrEqual(cta.y + cta.height)
            }
          }
        }
      } finally {
        global.Image = originalImage
      }
    })

    it("prevents badge overflow and resolves badge-vs-CTA coexistence by stacking when needed across square and portrait", async () => {
      const originalImage = global.Image
      class MockImage {
        crossOrigin = ""
        naturalWidth = 1080
        naturalHeight = 1350
        width = 1080
        height = 1350
        onload: (() => void) | null = null
        onerror: (() => void) | null = null
        set src(_val: string) {
          setTimeout(() => this.onload?.(), 0)
        }
      }
      global.Image = MockImage as any

      // Case A: Short badge + short CTA fit side-by-side cleanly on one row
      const sideBySideLayout = calculateAdLayout({
        ...baseInput,
        format: "square",
        badgeText: "$49"
      })
      const sbsBadge = sideBySideLayout.elements.badge!
      const sbsCta = sideBySideLayout.elements.ctaButton
      expect(sbsBadge.x + sbsBadge.width + 20).toBeLessThanOrEqual(sbsCta.x)

      // Case B: Very long badge (115 chars) + long CTA stack vertically without collision or overflow
      const maxBadge =
        "LIMITED TIME SUMMER LAUNCH SALE • SAVE 40% SITEWIDE PLUS FREE EXPRESS SHIPPING ON ALL STUDIO HEADPHONES TODAY ONLY!"
      const longCta = "Claim Your Exclusive Bundle Offer Today With Bonus Case"

      try {
        for (const format of allFormats) {
          for (const textPlacement of ["bottom", "top"] as const) {
            const { ctx, drawCalls, measureWidth } = createWidthAwareMockCtx()
            const mockCanvas = {
              width: 0,
              height: 0,
              getContext: jest.fn(() => ctx)
            } as unknown as HTMLCanvasElement

            const rendered = await renderAdCompositionToCanvas(
              {
                ...baseInput,
                format,
                logoImage: "data:image/png;base64,iVBORw0KGgo=",
                headline: "超軽量スタジオワイヤレスヘッドホン新登場",
                primaryText:
                  "超高音質ドライバーと最大40時間バッテリーで毎日のリスニングを革新しましょう。",
                description:
                  "Available at https://store.adcraft-audio.example.com/ultra-studio-pro-edition",
                callToAction: longCta,
                badgeText: maxBadge,
                styling: {
                  ...baseInput.styling,
                  textPlacement,
                  spacing: "relaxed",
                  fontScale: 1.25
                }
              },
              mockCanvas
            )

            const { safeMargins, dimensions } = rendered.layout
            const boxes = [
              rendered.layout.elements.logo,
              rendered.layout.elements.headline,
              rendered.layout.elements.primaryText,
              rendered.layout.elements.description,
              rendered.layout.elements.product,
              rendered.layout.elements.badge,
              rendered.layout.elements.ctaButton
            ].filter(Boolean) as Array<{
              x: number
              y: number
              width: number
              height: number
            }>

            for (const box of boxes) {
              expect(box.x).toBeGreaterThanOrEqual(safeMargins.left)
              expect(box.y).toBeGreaterThanOrEqual(safeMargins.top)
              expect(box.x + box.width).toBeLessThanOrEqual(
                dimensions.width - safeMargins.right
              )
              expect(box.y + box.height).toBeLessThanOrEqual(
                dimensions.height - safeMargins.bottom
              )
            }

            // Pairwise non-overlap across every element including stacked badge/CTA/description/product
            for (let i = 0; i < boxes.length; i++) {
              for (let j = i + 1; j < boxes.length; j++) {
                const a = boxes[i]
                const b = boxes[j]
                const overlapX = a.x < b.x + b.width && a.x + a.width > b.x
                const overlapY = a.y < b.y + b.height && a.y + a.height > b.y
                expect(overlapX && overlapY).toBe(false)
              }
            }

            // Verify every rendered pill text line stays within its allocated pill width
            const badge = rendered.layout.elements.badge!
            const cta = rendered.layout.elements.ctaButton
            const badgeDraws = drawCalls.filter(
              d => Math.abs(d.x - (badge.x + badge.width / 2)) <= 1 && d.y >= badge.y && d.y <= badge.y + badge.height
            )
            const ctaDraws = drawCalls.filter(
              d => Math.abs(d.x - (cta.x + cta.width / 2)) <= 1 && d.y >= cta.y && d.y <= cta.y + cta.height
            )
            expect(badgeDraws.length).toBeGreaterThanOrEqual(1)
            expect(ctaDraws.length).toBeGreaterThanOrEqual(1)

            for (const d of badgeDraws) {
              const size = parseInt(d.font.match(/(\d+)px/)?.[1] || "12", 10)
              expect(measureWidth(d.text, size)).toBeLessThanOrEqual(badge.width - 14)
            }
            for (const d of ctaDraws) {
              const size = parseInt(d.font.match(/(\d+)px/)?.[1] || "13", 10)
              expect(measureWidth(d.text, size)).toBeLessThanOrEqual(cta.width - 16)
            }
          }
        }
      } finally {
        global.Image = originalImage
      }
    })
  })

  describe("16. Phase 5.4 — Canvas Render & Blob Export Integrity", () => {
    function installMockImage(dimensions = { width: 100, height: 100 }) {
      const originalImage = global.Image
      class MockImage {
        width = dimensions.width
        height = dimensions.height
        naturalWidth = dimensions.width
        naturalHeight = dimensions.height
        crossOrigin: string | null = null
        onload: (() => void) | null = null
        onerror: (() => void) | null = null
        private _src = ""
        set src(val: string) {
          this._src = val
          setTimeout(() => this.onload?.(), 0)
        }
        get src() {
          return this._src
        }
      }
      global.Image = MockImage as any
      return () => {
        global.Image = originalImage
      }
    }

    function createSimpleMockCtx() {
      const grad = { addColorStop: jest.fn() }
      return {
        font: "16px sans-serif",
        fillStyle: "#000000",
        strokeStyle: "#000000",
        textAlign: "left",
        textBaseline: "top",
        imageSmoothingEnabled: true,
        imageSmoothingQuality: "high",
        shadowColor: "",
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: 0,
        globalAlpha: 1,
        lineWidth: 1,
        save: jest.fn(),
        restore: jest.fn(),
        beginPath: jest.fn(),
        roundRect: jest.fn(),
        rect: jest.fn(),
        clip: jest.fn(),
        fill: jest.fn(),
        stroke: jest.fn(),
        drawImage: jest.fn(),
        fillRect: jest.fn(),
        fillText: jest.fn(),
        measureText: (text: string) => ({ width: text.length * 9 }),
        createLinearGradient: () => grad
      }
    }

    it("rejects empty or 0x0 images cleanly in loadImage", async () => {
      await expect(loadImage("   ")).rejects.toThrow(/image source is empty/i)

      const restoreImage = installMockImage({ width: 0, height: 0 })
      try {
        await expect(loadImage("data:image/png;base64,iVBORw0KGgo=")).rejects.toThrow(
          /invalid dimensions/i
        )
      } finally {
        restoreImage()
      }
    })

    it("rejects null blobs, zero-byte blobs, and synchronous toBlob failures with AdCompositionError", async () => {
      const restoreImage = installMockImage()
      try {
        const mockCtx = createSimpleMockCtx()

        const nullBlobCanvas = {
          width: 0,
          height: 0,
          getContext: jest.fn(() => mockCtx),
          toBlob: (cb: (b: Blob | null) => void) => cb(null)
        } as unknown as HTMLCanvasElement

        await expect(renderAdComposition(baseInput, nullBlobCanvas)).rejects.toThrow(
          AdCompositionError
        )

        const emptyBlobCanvas = {
          width: 0,
          height: 0,
          getContext: jest.fn(() => mockCtx),
          toBlob: (cb: (b: Blob | null) => void, mime: string) =>
            cb(new Blob([], { type: mime }))
        } as unknown as HTMLCanvasElement

        await expect(renderAdComposition(baseInput, emptyBlobCanvas)).rejects.toThrow(
          /valid image blob/i
        )

        const throwingCanvas = {
          width: 0,
          height: 0,
          getContext: jest.fn(() => mockCtx),
          toBlob: () => {
            throw new Error("Tainted canvas")
          }
        } as unknown as HTMLCanvasElement

        await expect(renderAdComposition(baseInput, throwingCanvas)).rejects.toThrow(
          /Tainted canvas/i
        )
      } finally {
        restoreImage()
      }
    })

    it("validates toDataURL fallback payloads and supports JPEG/WebP output formats", async () => {
      const restoreImage = installMockImage()
      try {
        const mockCtx = createSimpleMockCtx()

        const validFallbackCanvas = {
          width: 0,
          height: 0,
          getContext: jest.fn(() => mockCtx),
          toDataURL: jest.fn(
            (mime: string) =>
              `data:${mime};base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==`
          )
        } as unknown as HTMLCanvasElement

        const jpegRes = await renderAdComposition(
          { ...baseInput, outputFormat: "jpeg", quality: 0.85 },
          validFallbackCanvas
        )
        expect(jpegRes.mimeType).toBe("image/jpeg")
        expect(jpegRes.blob.size).toBeGreaterThan(0)
        expect((validFallbackCanvas.toDataURL as jest.Mock)).toHaveBeenCalledWith(
          "image/jpeg",
          0.85
        )

        const webpRes = await renderAdComposition(
          { ...baseInput, outputFormat: "webp" },
          validFallbackCanvas
        )
        expect(webpRes.mimeType).toBe("image/webp")
        expect(webpRes.blob.size).toBeGreaterThan(0)
        expect((validFallbackCanvas.toDataURL as jest.Mock)).toHaveBeenCalledWith(
          "image/webp",
          0.92
        )

        const invalidFallbackCanvas = {
          width: 0,
          height: 0,
          getContext: jest.fn(() => mockCtx),
          toDataURL: () => "data:,"
        } as unknown as HTMLCanvasElement

        await expect(
          renderAdComposition(baseInput, invalidFallbackCanvas)
        ).rejects.toThrow(/invalid or empty image payload/i)
      } finally {
        restoreImage()
      }
    })

    it("releases temporary offscreen canvas dimensions after export while preserving explicit customCanvas dimensions", async () => {
      const restoreImage = installMockImage()
      const originalCreateElement = document.createElement.bind(document)
      const mockCtx = createSimpleMockCtx()
      let exportedWidthAtToBlob = 0
      let exportedHeightAtToBlob = 0

      const offscreenCanvas = {
        width: 0,
        height: 0,
        getContext: jest.fn(() => mockCtx),
        toBlob: (cb: (b: Blob | null) => void, mime: string) => {
          exportedWidthAtToBlob = offscreenCanvas.width
          exportedHeightAtToBlob = offscreenCanvas.height
          cb(new Blob(["offscreen-bytes"], { type: mime }))
        }
      } as unknown as HTMLCanvasElement

      const customCanvas = {
        width: 0,
        height: 0,
        getContext: jest.fn(() => mockCtx),
        toBlob: (cb: (b: Blob | null) => void, mime: string) => {
          cb(new Blob(["custom-bytes"], { type: mime }))
        }
      } as unknown as HTMLCanvasElement

      const createElementSpy = jest
        .spyOn(document, "createElement")
        .mockImplementation(((tagName: string) => {
          if (tagName === "canvas") {
            return offscreenCanvas as any
          }
          return originalCreateElement(tagName)
        }) as any)

      try {
        await renderAdComposition(baseInput)
        expect(exportedWidthAtToBlob).toBe(1080)
        expect(exportedHeightAtToBlob).toBe(1080)
        expect(offscreenCanvas.width).toBe(0)
        expect(offscreenCanvas.height).toBe(0)

        await renderAdComposition(baseInput, customCanvas)
        expect(customCanvas.width).toBe(1080)
        expect(customCanvas.height).toBe(1080)
      } finally {
        createElementSpy.mockRestore()
        restoreImage()
      }
    })
  })
})
