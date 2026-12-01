import { renderHook, act, render, fireEvent } from "@testing-library/react"
import React from "react"
import {
  AdCompositionInput,
  AdCompositionStylingSchema,
  AdFormatName,
  GeneratedAdCopy
} from "@/types/adcraft"
import {
  calculateAdLayout,
  calculateProductPlacement
} from "@/lib/adcraft/ad-layout-engine"
import { renderAdComposition } from "@/lib/adcraft/canvas-renderer"
import {
  PRODUCT_INTEGRATION_PRESETS,
  RESET_PRODUCT_STYLING_PATCH,
  buildAdCompositionInput,
  findMatchingProductPreset,
  getProductIntegrationHint,
  getProductIntegrationPresetPatch
} from "@/lib/adcraft/composition-helpers"
import {
  MAX_IMAGE_DIMENSION,
  MIN_IMAGE_DIMENSION,
  extractImageMetadataFromDataUrl,
  hasDisallowedImagePayload,
  validateImageDimensions
} from "@/lib/adcraft/image-asset-helpers"
import {
  MAX_FILE_SIZE_BYTES,
  initialAsset,
  initialStudioConfig,
  useAdStudio
} from "@/lib/adcraft/use-ad-studio"
import { AdStudioComposeStep } from "@/components/adcraft/ad-studio-compose-step"
import { AdStudioConfigStep } from "@/components/adcraft/ad-studio-config-step"
import { AdStudio } from "@/components/adcraft/ad-studio"

const mockRenderAdCompositionToCanvas = jest.fn()
const mockRenderAdComposition = jest.fn()

jest.mock("../../lib/adcraft/canvas-renderer", () => {
  const actual = jest.requireActual("../../lib/adcraft/canvas-renderer")
  return {
    ...actual,
    renderAdCompositionToCanvas: (...args: any[]) =>
      mockRenderAdCompositionToCanvas(...args),
    renderAdComposition: (...args: any[]) => mockRenderAdComposition(...args)
  }
})

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: jest.fn()
  })
}))

// ============================================================================
// Binary Fixture Builders for PNG, WebP, and JPEG Header Verification
// ============================================================================
function buildPngBytes(
  width: number,
  height: number,
  colorType: 2 | 3 | 4 | 6,
  withTrns = false
): Uint8Array {
  const ihdrLen = 13
  const trnsLen = withTrns ? 12 : 0
  const bytes = new Uint8Array(8 + 12 + ihdrLen + trnsLen)
  // PNG signature
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  // IHDR length = 13
  bytes[11] = 13
  bytes.set([0x49, 0x48, 0x44, 0x52], 12) // "IHDR"
  bytes[16] = (width >>> 24) & 0xff
  bytes[17] = (width >>> 16) & 0xff
  bytes[18] = (width >>> 8) & 0xff
  bytes[19] = width & 0xff
  bytes[20] = (height >>> 24) & 0xff
  bytes[21] = (height >>> 16) & 0xff
  bytes[22] = (height >>> 8) & 0xff
  bytes[23] = height & 0xff
  bytes[24] = 8 // bit depth
  bytes[25] = colorType

  if (withTrns) {
    const trnsStart = 8 + 12 + ihdrLen
    bytes.set([0x74, 0x52, 0x4e, 0x53], trnsStart + 4) // "tRNS"
  }
  return bytes
}

function buildWebpVp8xBytes(
  width: number,
  height: number,
  hasAlpha: boolean
): Uint8Array {
  const bytes = new Uint8Array(30)
  bytes.set([0x52, 0x49, 0x46, 0x46], 0) // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8) // WEBP
  bytes.set([0x56, 0x50, 0x38, 0x58], 12) // VP8X
  bytes[20] = hasAlpha ? 0x10 : 0x00
  const wMinus1 = width - 1
  const hMinus1 = height - 1
  bytes[24] = wMinus1 & 0xff
  bytes[25] = (wMinus1 >> 8) & 0xff
  bytes[26] = (wMinus1 >> 16) & 0xff
  bytes[27] = hMinus1 & 0xff
  bytes[28] = (hMinus1 >> 8) & 0xff
  bytes[29] = (hMinus1 >> 16) & 0xff
  return bytes
}

function buildWebpVp8lBytes(
  width: number,
  height: number,
  hasAlpha: boolean
): Uint8Array {
  const bytes = new Uint8Array(25)
  bytes.set([0x52, 0x49, 0x46, 0x46], 0)
  bytes.set([0x57, 0x45, 0x42, 0x50], 8)
  bytes.set([0x56, 0x50, 0x38, 0x4c], 12) // VP8L
  bytes[20] = 0x2f
  const bits =
    ((width - 1) & 0x3fff) |
    (((height - 1) & 0x3fff) << 14) |
    ((hasAlpha ? 1 : 0) << 28)
  bytes[21] = bits & 0xff
  bytes[22] = (bits >> 8) & 0xff
  bytes[23] = (bits >> 16) & 0xff
  bytes[24] = (bits >> 24) & 0xff
  return bytes
}

function buildJpegBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(15)
  bytes[0] = 0xff
  bytes[1] = 0xd8 // SOI
  bytes[2] = 0xff
  bytes[3] = 0xc0 // SOF0
  bytes[4] = 0x00
  bytes[5] = 0x0b // segLen = 11 (header + 1 component)
  bytes[6] = 8 // precision
  bytes[7] = (height >> 8) & 0xff
  bytes[8] = height & 0xff
  bytes[9] = (width >> 8) & 0xff
  bytes[10] = width & 0xff
  bytes[11] = 1 // num components
  return bytes
}

function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
  const base64 = Buffer.from(bytes).toString("base64")
  return `data:${mimeType};base64,${base64}`
}

function makeBinaryFile(
  bytes: Uint8Array,
  name: string,
  mimeType: string
): File {
  const buffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(buffer).set(bytes)
  return new File([buffer], name, { type: mimeType })
}

describe("Checkpoint 4.3 — Advanced Product Image Integration & Creative Asset Control", () => {
  const sampleDataUrl =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
  const secondProductDataUrl = bytesToDataUrl(
    buildPngBytes(400, 300, 6),
    "image/png"
  )

  const baseInput: AdCompositionInput = {
    format: "square",
    backgroundImage: sampleDataUrl,
    productImage: secondProductDataUrl,
    headline: "Precision Acoustic Engineering",
    primaryText:
      "Studio-grade wireless headphones crafted for focused listening anywhere.",
    description: "40-hour battery • Adaptive ANC",
    callToAction: "Shop Now",
    price: "$249",
    offer: "Launch Deal",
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

  const mockCopy: GeneratedAdCopy = {
    headline: "Studio Sound Reinvented",
    primaryText:
      "Experience reference-grade acoustics built for daily studio focus.",
    description: "Free express shipping and two-year studio warranty.",
    callToAction: "Shop Now",
    visualDirection: "Matte headphones centered on minimalist slate pedestal.",
    backgroundPrompt:
      "Minimalist sunlit slate studio pedestal with clean open space, no text",
    suggestedLayout: {
      textPlacement: "bottom",
      productPlacement: "floating",
      colorPaletteSuggestion: ["#2563EB", "#0F172A"]
    },
    headlineAlternatives: [
      "Pure Acoustic Precision",
      "Claim Your Studio Edge"
    ],
    copyAlternatives: [
      "Turn any desk into an acoustic sanctuary with adaptive clarity.",
      "An editorial instrument engineered for uninterrupted creative flow."
    ]
  }

  const mockBackgroundItem = {
    id: "bg-1",
    visual: {
      base64: sampleDataUrl.split(",")[1],
      dataUrl: sampleDataUrl,
      format: "webp" as const,
      aspectRatio: "1:1",
      finishReason: "SUCCESS",
      width: 1080,
      height: 1080
    },
    promptUsed: mockCopy.backgroundPrompt,
    negativePromptUsed: "",
    formatUsed: "square" as const,
    providerUsed: "cloudflare" as const,
    modelUsed: "@cf/black-forest-labs/flux-2-klein-9b" as const,
    width: 1080,
    height: 1080,
    aspectRatio: "1:1",
    stabilityAspectRatio: "1:1",
    generatedAt: "2026-11-30T10:00:00Z"
  }

  afterEach(() => {
    jest.restoreAllMocks()
    mockRenderAdCompositionToCanvas.mockReset()
    mockRenderAdComposition.mockReset()
    jest.useRealTimers()
  })

  // =========================================================================
  // 1. PRODUCT PLACEMENT, SCALING & POSITION BOUNDARIES ACROSS ALL FORMATS
  // =========================================================================
  describe("1-4. Product Placement, Scaling, Boundaries & Format Responsiveness", () => {
    it("supports fine-grained horizontal & vertical offsets and horizontal alignment strictly clamped within availableBox", () => {
      const box = { x: 60, y: 200, width: 960, height: 600 }
      const fitted = { width: 320, height: 320 }

      const leftPos = calculateProductPlacement("center", fitted, box, "square", {
        align: "left"
      })
      expect(leftPos.x).toBe(60)
      expect(leftPos.y).toBe(340)

      const rightPos = calculateProductPlacement(
        "floating",
        fitted,
        box,
        "square",
        { align: "right" }
      )
      expect(rightPos.x).toBe(60 + 960 - 320) // 700
      expect(rightPos.y).toBe(200 + Math.round((600 - 320) * 0.25)) // 270

      // Extreme offsets (-100..+100 and even out-of-range clamping) stay strictly inside box
      const topLeftExtreme = calculateProductPlacement(
        "center",
        fitted,
        box,
        "square",
        { offsetX: -150, offsetY: -150 }
      )
      expect(topLeftExtreme.x).toBe(60)
      expect(topLeftExtreme.y).toBe(200)

      const bottomRightExtreme = calculateProductPlacement(
        "floating",
        fitted,
        box,
        "square",
        { offsetX: 150, offsetY: 150 }
      )
      expect(bottomRightExtreme.x).toBe(700)
      expect(bottomRightExtreme.y).toBe(200 + 600 - 320) // 480
    })

    it("scales product monotonically from 0.5 to 1.25 while strictly preserving aspect ratio and never overflowing", () => {
      const scales = [0.5, 0.75, 1.0, 1.15, 1.25]
      const widths: number[] = []

      for (const productScale of scales) {
        const layout = calculateAdLayout(
          {
            ...baseInput,
            format: "portrait",
            styling: {
              ...baseInput.styling,
              productScale
            }
          },
          {
            background: { width: 1080, height: 1350 },
            product: { width: 1200, height: 800 } // 3:2 ratio
          }
        )
        const prod = layout.elements.product
        widths.push(prod.width)
        expect(Math.abs(prod.width / prod.height - 1.5)).toBeLessThan(0.03)
        expect(prod.x).toBeGreaterThanOrEqual(layout.safeMargins.left)
        expect(prod.x + prod.width).toBeLessThanOrEqual(
          layout.dimensions.width - layout.safeMargins.right
        )
        expect(prod.y).toBeGreaterThan(
          layout.elements.headline.y + layout.elements.headline.height
        )
        expect(prod.y + prod.height).toBeLessThan(
          layout.elements.primaryText.y
        )
      }

      for (let i = 1; i < widths.length; i++) {
        expect(widths[i]).toBeGreaterThan(widths[i - 1])
      }
    })

    it("enforces format-specific safe boundaries and non-overlapping copy across Square, Portrait, Story, and Landscape", () => {
      const formats: AdFormatName[] = ["square", "portrait", "story", "landscape"]
      const offsets = [
        { x: -100, y: -100 },
        { x: 0, y: 0 },
        { x: 100, y: 100 }
      ]

      for (const format of formats) {
        for (const offset of offsets) {
          const layout = calculateAdLayout(
            {
              ...baseInput,
              format,
              logoImage: sampleDataUrl,
              styling: {
                ...baseInput.styling,
                textPlacement: format === "landscape" ? "right" : "top",
                productPlacement: "floating",
                productScale: 0.75,
                productOffsetX: offset.x,
                productOffsetY: offset.y
              }
            },
            {
              background: { width: 1200, height: 1200 },
              product: { width: 600, height: 600 },
              logo: { width: 180, height: 50 }
            }
          )

          const prod = layout.elements.product
          const { safeMargins, dimensions } = layout
          expect(prod.x).toBeGreaterThanOrEqual(safeMargins.left)
          expect(prod.x + prod.width).toBeLessThanOrEqual(
            dimensions.width - safeMargins.right
          )
          expect(prod.y).toBeGreaterThanOrEqual(safeMargins.top)
          expect(prod.y + prod.height).toBeLessThanOrEqual(
            dimensions.height - safeMargins.bottom
          )

          // Verify zero bounding-box overlap with headline, primaryText, description, badge, ctaButton, logo
          const textRegions = [
            layout.elements.headline,
            layout.elements.primaryText,
            layout.elements.description,
            layout.elements.badge,
            layout.elements.ctaButton,
            layout.elements.logo
          ].filter(Boolean) as Array<{
            x: number
            y: number
            width: number
            height: number
          }>

          for (const box of textRegions) {
            const overlapsX =
              prod.x < box.x + box.width && prod.x + prod.width > box.x
            const overlapsY =
              prod.y < box.y + box.height && prod.y + prod.height > box.y
            expect(overlapsX && overlapsY).toBe(false)
          }
        }
      }
    })

    it("rejects out-of-range product styling values via AdCompositionStylingSchema", () => {
      expect(
        AdCompositionStylingSchema.safeParse({
          productOffsetX: -120
        }).success
      ).toBe(false)
      expect(
        AdCompositionStylingSchema.safeParse({
          productOpacity: 0.05
        }).success
      ).toBe(false)
      expect(
        AdCompositionStylingSchema.safeParse({
          productShadowBlur: 120
        }).success
      ).toBe(false)
      expect(
        AdCompositionStylingSchema.safeParse({
          productAlign: "left",
          productOffsetX: -45,
          productOffsetY: 30,
          productOpacity: 0.9,
          productLayer: "below-scrim",
          productShadowEnabled: true,
          productShadowIntensity: 0.4,
          productShadowBlur: 32,
          productShadowOffsetX: 4,
          productShadowOffsetY: 16,
          productTreatment: "pedestal-shadow"
        }).success
      ).toBe(true)
    })
  })

  // =========================================================================
  // 2. CANVAS SHADOW RENDERING, TRANSPARENCY, TREATMENTS & LAYER ORDER
  // =========================================================================
  describe("5-6. Product Shadow Rendering, Treatments, Opacity, Layering & Transparency", () => {
    function createRichMockCanvas() {
      const operations: string[] = []
      const drawImageCalls: Array<{
        src: string
        x: number
        y: number
        w: number
        h: number
        alpha: number
        shadowColor: string
        shadowBlur: number
        shadowOffsetX: number
        shadowOffsetY: number
      }> = []

      let fontNow = "normal 16px sans-serif"
      let fillStyleNow: any = "#000000"
      let textAlignNow = "left"
      let globalAlphaNow = 1
      let shadowColorNow = "transparent"
      let shadowBlurNow = 0
      let shadowOffsetXNow = 0
      let shadowOffsetYNow = 0
      const stateStack: Array<{
        globalAlpha: number
        shadowColor: string
        shadowBlur: number
        shadowOffsetX: number
        shadowOffsetY: number
      }> = []

      const mockCtx = {
        get font() {
          return fontNow
        },
        set font(v: string) {
          fontNow = v
        },
        get fillStyle() {
          return fillStyleNow
        },
        set fillStyle(v: any) {
          fillStyleNow = v
        },
        get textAlign() {
          return textAlignNow
        },
        set textAlign(v: string) {
          textAlignNow = v
        },
        get globalAlpha() {
          return globalAlphaNow
        },
        set globalAlpha(v: number) {
          globalAlphaNow = v
        },
        get shadowColor() {
          return shadowColorNow
        },
        set shadowColor(v: string) {
          shadowColorNow = v
        },
        get shadowBlur() {
          return shadowBlurNow
        },
        set shadowBlur(v: number) {
          shadowBlurNow = v
        },
        get shadowOffsetX() {
          return shadowOffsetXNow
        },
        set shadowOffsetX(v: number) {
          shadowOffsetXNow = v
        },
        get shadowOffsetY() {
          return shadowOffsetYNow
        },
        set shadowOffsetY(v: number) {
          shadowOffsetYNow = v
        },
        imageSmoothingEnabled: true,
        imageSmoothingQuality: "high",
        textBaseline: "top",
        save: jest.fn(() => {
          stateStack.push({
            globalAlpha: globalAlphaNow,
            shadowColor: shadowColorNow,
            shadowBlur: shadowBlurNow,
            shadowOffsetX: shadowOffsetXNow,
            shadowOffsetY: shadowOffsetYNow
          })
        }),
        restore: jest.fn(() => {
          const prev = stateStack.pop()
          if (prev) {
            globalAlphaNow = prev.globalAlpha
            shadowColorNow = prev.shadowColor
            shadowBlurNow = prev.shadowBlur
            shadowOffsetXNow = prev.shadowOffsetX
            shadowOffsetYNow = prev.shadowOffsetY
          }
        }),
        translate: jest.fn(),
        scale: jest.fn(),
        beginPath: jest.fn(),
        roundRect: jest.fn(),
        fill: jest.fn(),
        stroke: jest.fn(),
        fillRect: jest.fn(() => {
          operations.push("fillRect")
        }),
        fillText: jest.fn(),
        measureText: (text: string) => ({ width: text.length * 10 }),
        createLinearGradient: () => ({
          addColorStop: jest.fn()
        }),
        createRadialGradient: jest.fn(() => ({
          addColorStop: jest.fn()
        })),
        drawImage: jest.fn(
          (img: any, x: number, y: number, w: number, h: number) => {
            operations.push(`drawImage:${img.src === secondProductDataUrl ? "product" : "bg"}`)
            drawImageCalls.push({
              src: img.src,
              x,
              y,
              w,
              h,
              alpha: globalAlphaNow,
              shadowColor: shadowColorNow,
              shadowBlur: shadowBlurNow,
              shadowOffsetX: shadowOffsetXNow,
              shadowOffsetY: shadowOffsetYNow
            })
          }
        )
      }

      const mockCanvas = {
        width: 0,
        height: 0,
        getContext: jest.fn(() => mockCtx),
        toBlob: (cb: (b: Blob | null) => void, mime: string) => {
          cb(new Blob(["rendered-product-ad"], { type: mime }))
        }
      } as unknown as HTMLCanvasElement

      return { mockCtx, mockCanvas, drawImageCalls, operations }
    }

    it("renders configurable product shadow, opacity, spotlight/pedestal/card treatments, and below-scrim layer ordering", async () => {
      const actualRenderer = jest.requireActual(
        "../../lib/adcraft/canvas-renderer"
      ) as typeof import("@/lib/adcraft/canvas-renderer")

      const originalImage = global.Image
      class MockImage {
        crossOrigin = ""
        naturalWidth = 800
        naturalHeight = 800
        width = 800
        height = 800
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

      try {
        // Case A: Custom shadow + opacity + spotlight treatment (above-scrim)
        const mockA = createRichMockCanvas()
        await actualRenderer.renderAdComposition(
          {
            ...baseInput,
            styling: {
              ...baseInput.styling,
              productOpacity: 0.85,
              productLayer: "above-scrim",
              productShadowEnabled: true,
              productShadowIntensity: 0.55,
              productShadowBlur: 40,
              productShadowOffsetX: 6,
              productShadowOffsetY: 20,
              productTreatment: "spotlight"
            }
          },
          mockA.mockCanvas
        )

        const prodDrawA = mockA.drawImageCalls.find(
          c => c.src === secondProductDataUrl
        )
        expect(prodDrawA).toBeDefined()
        expect(prodDrawA?.alpha).toBe(0.85)
        expect(prodDrawA?.shadowColor).toBe("rgba(0, 0, 0, 0.55)")
        expect(prodDrawA?.shadowBlur).toBe(40)
        expect(prodDrawA?.shadowOffsetX).toBe(6)
        expect(prodDrawA?.shadowOffsetY).toBe(20)
        expect(mockA.mockCtx.createRadialGradient).toHaveBeenCalled()

        // Case B: Shadow disabled + framed-card + below-scrim ordering
        const mockB = createRichMockCanvas()
        const renderedB = await actualRenderer.renderAdCompositionToCanvas(
          {
            ...baseInput,
            styling: {
              ...baseInput.styling,
              productLayer: "below-scrim",
              productShadowEnabled: false,
              productTreatment: "framed-card"
            }
          },
          mockB.mockCanvas
        )

        expect(renderedB.layout.layerOrder.indexOf("product")).toBeLessThan(
          renderedB.layout.layerOrder.indexOf("scrim")
        )
        const prodDrawB = mockB.drawImageCalls.find(
          c => c.src === secondProductDataUrl
        )
        expect(prodDrawB?.shadowColor).toBe("transparent")
        expect(prodDrawB?.shadowBlur).toBe(0)
        // Product is inset inside framed card
        expect(prodDrawB!.w).toBeLessThan(renderedB.layout.elements.product.width)
        expect(mockB.mockCtx.stroke).toHaveBeenCalled()
      } finally {
        global.Image = originalImage
      }
    })

    it("detects transparent PNG/WebP alpha channels and opaque JPEG/PNG payloads accurately", () => {
      const rgbaPng = bytesToDataUrl(buildPngBytes(400, 300, 6), "image/png")
      const rgbPng = bytesToDataUrl(buildPngBytes(400, 300, 2), "image/png")
      const trnsPng = bytesToDataUrl(
        buildPngBytes(128, 96, 3, true),
        "image/png"
      )
      const alphaWebpX = bytesToDataUrl(
        buildWebpVp8xBytes(512, 512, true),
        "image/webp"
      )
      const alphaWebpL = bytesToDataUrl(
        buildWebpVp8lBytes(300, 200, true),
        "image/webp"
      )
      const opaqueJpeg = bytesToDataUrl(buildJpegBytes(800, 600), "image/jpeg")

      expect(extractImageMetadataFromDataUrl(rgbaPng)).toEqual({
        width: 400,
        height: 300,
        mimeType: "image/png",
        hasAlpha: true
      })
      expect(extractImageMetadataFromDataUrl(rgbPng)).toEqual({
        width: 400,
        height: 300,
        mimeType: "image/png",
        hasAlpha: false
      })
      expect(extractImageMetadataFromDataUrl(trnsPng)).toEqual({
        width: 128,
        height: 96,
        mimeType: "image/png",
        hasAlpha: true
      })
      expect(extractImageMetadataFromDataUrl(alphaWebpX)).toEqual({
        width: 512,
        height: 512,
        mimeType: "image/webp",
        hasAlpha: true
      })
      expect(extractImageMetadataFromDataUrl(alphaWebpL)).toEqual({
        width: 300,
        height: 200,
        mimeType: "image/webp",
        hasAlpha: true
      })
      expect(extractImageMetadataFromDataUrl(opaqueJpeg)).toEqual({
        width: 800,
        height: 600,
        mimeType: "image/jpeg",
        hasAlpha: false
      })
    })
  })

  // =========================================================================
  // 3. PRODUCT IMAGE VALIDATION, REPLACEMENT & REMOVAL
  // =========================================================================
  describe("7-8. Product Image Validation, Replacement & Removal", () => {
    it("enforces min/max dimensions, empty files, 10MB limit, and spoofed payloads without breaking valid uploads", async () => {
      expect(validateImageDimensions(16, 64).valid).toBe(false)
      expect(validateImageDimensions(MIN_IMAGE_DIMENSION, MIN_IMAGE_DIMENSION).valid).toBe(
        true
      )
      expect(
        validateImageDimensions(MAX_IMAGE_DIMENSION + 1, 500).valid
      ).toBe(false)
      expect(
        hasDisallowedImagePayload(
          bytesToDataUrl(Buffer.from("GIF89a..."), "image/png")
        )
      ).toBe(true)

      const { result } = renderHook(() => useAdStudio())

      // Empty file rejected
      const emptyFile = new File([], "empty.png", { type: "image/png" })
      await act(async () => {
        expect(await result.current.handleProductImageSelect(emptyFile)).toBe(
          false
        )
      })
      expect(result.current.validationErrors.productImage).toContain("empty")

      // Oversized (> 10MB) file rejected
      const bigFile = new File(["x"], "huge.png", { type: "image/png" })
      Object.defineProperty(bigFile, "size", { value: MAX_FILE_SIZE_BYTES + 10 })
      await act(async () => {
        expect(await result.current.handleProductImageSelect(bigFile)).toBe(
          false
        )
      })
      expect(result.current.validationErrors.productImage).toContain("10MB limit")

      // Undersized dimension (16x16 PNG) rejected
      const tinyPngFile = makeBinaryFile(
        buildPngBytes(16, 16, 6),
        "tiny.png",
        "image/png"
      )
      await act(async () => {
        expect(await result.current.handleProductImageSelect(tinyPngFile)).toBe(
          false
        )
      })
      expect(result.current.validationErrors.productImage).toContain("too small")

      // Valid transparent PNG (256x256) accepted with dimensions + hasAlpha
      const validPng = makeBinaryFile(
        buildPngBytes(256, 256, 6),
        "headphones-cutout.png",
        "image/png"
      )
      await act(async () => {
        expect(await result.current.handleProductImageSelect(validPng)).toBe(
          true
        )
      })
      expect(result.current.productImage.name).toBe("headphones-cutout.png")
      expect(result.current.productImage.width).toBe(256)
      expect(result.current.productImage.height).toBe(256)
      expect(result.current.productImage.hasAlpha).toBe(true)

      // Replace with opaque JPEG (640x480) updates asset metadata cleanly
      const replacementJpeg = makeBinaryFile(
        buildJpegBytes(640, 480),
        "headphones-studio.jpg",
        "image/jpeg"
      )
      await act(async () => {
        expect(
          await result.current.handleProductImageSelect(replacementJpeg)
        ).toBe(true)
      })
      expect(result.current.productImage.name).toBe("headphones-studio.jpg")
      expect(result.current.productImage.width).toBe(640)
      expect(result.current.productImage.height).toBe(480)
      expect(result.current.productImage.hasAlpha).toBe(false)

      // Remove product image clears state cleanly
      act(() => {
        result.current.handleProductImageRemove()
      })
      expect(result.current.productImage).toEqual(initialAsset)
      expect(result.current.compositionInput?.productImage).toBeUndefined()
    })

    it("surfaces Replace/Remove controls and checkerboard transparency preview in Step 1 and Step 4", async () => {
      const onProductImageSelect = jest.fn().mockResolvedValue(true)
      const onProductImageRemove = jest.fn()

      const { getByText, getByTestId, unmount } = render(
        React.createElement(AdStudioConfigStep, {
          config: initialStudioConfig,
          productImage: {
            ...initialAsset,
            dataUrl: secondProductDataUrl,
            name: "cutout.png",
            size: 4096,
            width: 400,
            height: 300,
            hasAlpha: true
          },
          logoImage: initialAsset,
          validationErrors: {},
          onConfigChange: jest.fn(),
          onProductImageSelect,
          onProductImageRemove,
          onLogoImageSelect: jest.fn(),
          onLogoImageRemove: jest.fn(),
          onContinue: jest.fn()
        })
      )

      expect(getByTestId("step1-product-preview-frame")).toBeTruthy()
      expect(getByText(/400 × 300 px/)).toBeTruthy()
      expect(getByText("Transparent Cutout")).toBeTruthy()
      expect(getByText("Replace")).toBeTruthy()
      fireEvent.click(getByText("Remove"))
      expect(onProductImageRemove).toHaveBeenCalledTimes(1)

      unmount()
    })
  })

  // =========================================================================
  // 4. PRESETS, VARIATION ISOLATION, PRESERVATION, CANVAS PREVIEW & EXPORT
  // =========================================================================
  describe("9-14. Product Presets, Variation Compatibility, Canvas Preview & Export", () => {
    const createReadyStep4State = () => ({
      currentStep: 4,
      config: {
        ...initialStudioConfig,
        productName: "Aero Studio Headphones",
        productDescription: "Wireless over-ear reference headphones.",
        price: "$249",
        offer: "20% OFF",
        format: "square" as const
      },
      productImage: {
        ...initialAsset,
        dataUrl: secondProductDataUrl,
        name: "aero-cutout.png",
        size: 5120,
        width: 400,
        height: 300,
        hasAlpha: true
      },
      logoImage: initialAsset,
      generatedCopy: mockCopy,
      editableCopy: {
        headline: mockCopy.headline,
        primaryText: mockCopy.primaryText,
        description: mockCopy.description,
        callToAction: mockCopy.callToAction,
        backgroundPrompt: mockCopy.backgroundPrompt
      },
      generatedBackgrounds: [mockBackgroundItem],
      selectedBackgroundId: mockBackgroundItem.id
    })

    it("applies product integration presets without overwriting copy, background, or colors, and suggests helpful integration hints", () => {
      for (const preset of PRODUCT_INTEGRATION_PRESETS) {
        const patch = getProductIntegrationPresetPatch(preset.id)
        expect(patch.productPlacement).toBeDefined()
        expect((patch as any).headline).toBeUndefined()
        expect((patch as any).accentColor).toBeUndefined()
        expect((patch as any).textPlacement).toBeUndefined()

        const merged = {
          textPlacement: "bottom" as const,
          productPlacement: "center" as const,
          primaryColor: "#000000",
          accentColor: "#2563EB",
          textColor: "light" as const,
          ...patch
        }
        expect(findMatchingProductPreset(merged)).toBe(preset.id)
      }

      const opaqueHint = getProductIntegrationHint(
        { dataUrl: sampleDataUrl, hasAlpha: false },
        {
          textPlacement: "bottom",
          productPlacement: "center",
          primaryColor: "#000000",
          accentColor: "#2563EB",
          textColor: "light",
          productTreatment: "none"
        }
      )
      expect(opaqueHint).toContain("Opaque image detected")

      const scrimHint = getProductIntegrationHint(
        { dataUrl: sampleDataUrl, hasAlpha: true },
        {
          textPlacement: "bottom",
          productPlacement: "center",
          primaryColor: "#000000",
          accentColor: "#2563EB",
          textColor: "light",
          productLayer: "below-scrim",
          overlayOpacity: 0.85
        }
      )
      expect(scrimHint).toContain("Above Scrim")
    })

    it("isolates product styling per variation, preserves across selection/restore/navigation, and exports selected variation config", async () => {
      mockRenderAdComposition.mockImplementation(async (input: any) => ({
        blob: new Blob(["exported-bytes"], { type: "image/png" }),
        dimensions: { width: 1080, height: 1080 },
        format: input.format,
        mimeType: "image/png",
        renderedAt: "2026-11-30T11:00:00.000Z"
      }))

      const originalCreateObjectURL = URL.createObjectURL
      const originalRevokeObjectURL = URL.revokeObjectURL
      URL.createObjectURL = jest.fn(() => "blob:http://localhost/product-var")
      URL.revokeObjectURL = jest.fn()
      const clickSpy = jest
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => {})

      try {
        const { result } = renderHook(() =>
          useAdStudio(createReadyStep4State())
        )

        act(() => {
          result.current.handleGeneratePresetVariations()
        })

        expect(result.current.variations).toHaveLength(4)
        const var0Id = result.current.variations[0].id
        const var1Id = result.current.variations[1].id

        // Customize Variation 1's product integration heavily
        act(() => {
          result.current.handleSelectVariation(var0Id)
          result.current.handleCompositionStylePatch(
            getProductIntegrationPresetPatch("large-hero")
          )
          result.current.handleCompositionStyleChange("productOffsetX", 35)
          result.current.handleCompositionStyleChange("productOffsetY", -20)
          result.current.handleCompositionStyleChange("productOpacity", 0.9)
          result.current.handleCompositionStyleChange(
            "productLayer",
            "below-scrim"
          )
          result.current.handleCompositionStyleChange(
            "productShadowBlur",
            44
          )
        })

        // Copy & colors remain intact
        expect(result.current.editableCopy.headline).toBe(mockCopy.headline)
        expect(result.current.compositionInput?.styling).toEqual(
          expect.objectContaining({
            productScale: 1.2,
            productOffsetX: 35,
            productOffsetY: -20,
            productOpacity: 0.9,
            productLayer: "below-scrim",
            productShadowBlur: 44,
            productTreatment: "pedestal-shadow"
          })
        )

        // Sibling Variation 2 must remain completely unaffected
        act(() => {
          result.current.handleSelectVariation(var1Id)
        })
        expect(result.current.compositionStyling.productOffsetX).not.toBe(35)
        expect(result.current.compositionStyling.productOpacity).toBe(1)
        expect(result.current.compositionStyling.productLayer).toBe("above-scrim")

        // Switch back to Variation 1 and export it -> renderAdComposition receives exact product settings
        act(() => {
          result.current.handleSelectVariation(var0Id)
        })
        let exportOk = false
        await act(async () => {
          exportOk = await result.current.handleExportAd()
        })
        expect(exportOk).toBe(true)
        expect(mockRenderAdComposition).toHaveBeenCalledWith(
          expect.objectContaining({
            productImage: secondProductDataUrl,
            styling: expect.objectContaining({
              productScale: 1.2,
              productOffsetX: 35,
              productOffsetY: -20,
              productOpacity: 0.9,
              productLayer: "below-scrim",
              productShadowBlur: 44
            })
          })
        )

        // Restore Variation 1 returns to initialSnapshot product configuration
        act(() => {
          result.current.handleRestoreVariation(var0Id)
        })
        expect(result.current.compositionStyling.productOffsetX).toBe(0)
        expect(result.current.compositionStyling.productOpacity).toBe(1)
        expect(result.current.compositionStyling.productLayer).toBe("above-scrim")
      } finally {
        URL.createObjectURL = originalCreateObjectURL
        URL.revokeObjectURL = originalRevokeObjectURL
        clickSpy.mockRestore()
      }
    })

    it("renders Step 4 product integration controls, triggers presets/sliders/replace/remove without AI calls, and updates real Canvas preview", async () => {
      const originalFetch = global.fetch
      const fetchSpy = jest.fn()
      global.fetch = fetchSpy as any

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

      try {
        const onStyleChange = jest.fn()
        const onStylePatch = jest.fn()
        const onProductImageRemove = jest.fn()

        const built = buildAdCompositionInput({
          config: {
            format: "square",
            productName: "Aero",
            brandName: "AeroAudio",
            price: "$249",
            offer: "20% OFF",
            callToAction: "Shop Now"
          },
          editableCopy: {
            headline: mockCopy.headline,
            primaryText: mockCopy.primaryText,
            description: mockCopy.description,
            callToAction: mockCopy.callToAction,
            backgroundPrompt: mockCopy.backgroundPrompt
          },
          productImage: { dataUrl: secondProductDataUrl },
          selectedBackground: mockBackgroundItem
        })

        const { getByLabelText, getByText, getByTestId } = render(
          React.createElement(AdStudioComposeStep, {
            config: {
              ...initialStudioConfig,
              productName: "Aero",
              price: "$249",
              offer: "20% OFF"
            },
            generatedCopy: mockCopy,
            editableCopy: {
              headline: mockCopy.headline,
              primaryText: mockCopy.primaryText,
              description: mockCopy.description,
              callToAction: mockCopy.callToAction,
              backgroundPrompt: mockCopy.backgroundPrompt
            },
            editableBadgeText: "$249 • 20% OFF",
            productImage: {
              ...initialAsset,
              dataUrl: secondProductDataUrl,
              name: "aero-cutout.png",
              size: 5120,
              width: 400,
              height: 300,
              hasAlpha: true
            },
            logoImage: initialAsset,
            compositionStyling: {
              textPlacement: "bottom",
              productPlacement: "center",
              primaryColor: "#000000",
              accentColor: "#2563EB",
              textColor: "light"
            },
            compositionInput: built.input,
            compositionInputError: null,
            exportFormat: "png",
            exportQuality: 0.92,
            isExporting: false,
            exportError: null,
            lastExportResult: null,
            showInlinePreview: true,
            onCopyFieldChange: jest.fn(),
            onEditableBadgeTextChange: jest.fn(),
            onStyleChange,
            onStylePatch,
            onProductImageSelect: jest.fn().mockResolvedValue(true),
            onProductImageRemove,
            onRestoreCopyFromGenerated: jest.fn(),
            onResetCompositionStyling: jest.fn(),
            onExportFormatChange: jest.fn(),
            onExportQualityChange: jest.fn(),
            onExportAd: jest.fn().mockResolvedValue(true),
            onPrevStep: jest.fn()
          })
        )

        await act(async () => {
          await new Promise(resolve => setTimeout(resolve, 60))
        })
        expect(getByTestId("ad-canvas-preview")).toBeTruthy()
        expect(mockRenderAdCompositionToCanvas).toHaveBeenCalled()

        expect(getByTestId("compose-product-preview-thumb")).toBeTruthy()
        expect(getByText(/400 × 300 px/)).toBeTruthy()
        expect(getByText("Transparent Cutout")).toBeTruthy()

        fireEvent.click(getByText("Floating Product"))
        expect(onStylePatch).toHaveBeenCalledWith(
          getProductIntegrationPresetPatch("floating")
        )

        fireEvent.change(getByLabelText("Product Horizontal Alignment"), {
          target: { value: "left" }
        })
        expect(onStyleChange).toHaveBeenCalledWith("productAlign", "left")

        fireEvent.change(getByLabelText("Horizontal Position"), {
          target: { value: "25" }
        })
        expect(onStyleChange).toHaveBeenCalledWith("productOffsetX", 25)

        fireEvent.change(getByLabelText("Vertical Position"), {
          target: { value: "-30" }
        })
        expect(onStyleChange).toHaveBeenCalledWith("productOffsetY", -30)

        fireEvent.change(getByLabelText("Background Separation"), {
          target: { value: "framed-card" }
        })
        expect(onStyleChange).toHaveBeenCalledWith(
          "productTreatment",
          "framed-card"
        )

        fireEvent.change(getByLabelText("Product Layering"), {
          target: { value: "below-scrim" }
        })
        expect(onStyleChange).toHaveBeenCalledWith(
          "productLayer",
          "below-scrim"
        )

        fireEvent.change(getByLabelText("Product Opacity"), {
          target: { value: "0.75" }
        })
        expect(onStyleChange).toHaveBeenCalledWith("productOpacity", 0.75)

        fireEvent.change(getByLabelText("Shadow Intensity"), {
          target: { value: "0.6" }
        })
        expect(onStyleChange).toHaveBeenCalledWith(
          "productShadowIntensity",
          0.6
        )

        fireEvent.change(getByLabelText("Shadow Blur"), {
          target: { value: "42" }
        })
        expect(onStyleChange).toHaveBeenCalledWith("productShadowBlur", 42)

        fireEvent.click(getByText("Reset Product"))
        expect(onStylePatch).toHaveBeenCalledWith(RESET_PRODUCT_STYLING_PATCH)

        fireEvent.click(getByText("Remove Image"))
        expect(onProductImageRemove).toHaveBeenCalledTimes(1)

        // Zero AI network requests made by product editing
        expect(fetchSpy).not.toHaveBeenCalled()
      } finally {
        global.fetch = originalFetch
      }
    })

    it("preserves full Step 1 -> Step 4 Studio integration including product upload, live Canvas update, and removal", async () => {
      const originalFetch = global.fetch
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

      global.fetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              copy: mockCopy,
              platform: "instagram",
              format: {
                name: "square",
                label: "Square (1:1)",
                width: 1080,
                height: 1080,
                aspectRatio: "1:1"
              },
              metadata: {
                provider: "cloudflare",
                model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
                source: "ai",
                generatedAt: "2026-11-30T10:00:00Z",
                productName: "Aero Studio"
              }
            }
          })
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              image: mockBackgroundItem.visual,
              format: {
                name: "square",
                label: "Square (1:1)",
                width: 1080,
                height: 1080,
                aspectRatio: "1:1",
                stabilityAspectRatio: "1:1"
              },
              metadata: {
                provider: "cloudflare",
                model: "@cf/black-forest-labs/flux-2-klein-9b",
                generatedAt: "2026-11-30T10:01:00Z",
                promptLength: mockCopy.backgroundPrompt.length
              }
            }
          })
        }) as any

      try {
        const {
          getByRole,
          getByLabelText,
          getByText,
          getByTestId,
          queryByTestId
        } = render(React.createElement(AdStudio, { workspaceId: "ws-123" }))

        fireEvent.change(getByLabelText(/Product Name/i), {
          target: { value: "Aero Studio" }
        })
        fireEvent.change(
          document.querySelector('textarea[placeholder*="key benefits"]')!,
          { target: { value: "Wireless acoustic headphones with studio isolation." } }
        )

        // Upload valid transparent PNG in Step 1
        const fileInput = document.querySelector(
          'input[type="file"]'
        ) as HTMLInputElement
        const validPng = makeBinaryFile(
          buildPngBytes(320, 320, 6),
          "aero-cutout.png",
          "image/png"
        )
        await act(async () => {
          fireEvent.change(fileInput, { target: { files: [validPng] } })
          await new Promise(resolve => setTimeout(resolve, 25))
        })

        expect(getByText(/320 × 320 px/)).toBeTruthy()

        fireEvent.click(
          getByRole("button", { name: /Continue to Copy Generation/i })
        )
        await act(async () => {
          fireEvent.click(
            getByRole("button", { name: /Generate Ad Copy with Cloudflare AI/i })
          )
        })
        fireEvent.click(
          getByRole("button", { name: /Continue to Background Generation/i })
        )
        await act(async () => {
          fireEvent.click(
            getByRole("button", {
              name: /Generate Background with Stability AI/i
            })
          )
        })
        fireEvent.click(
          getByRole("button", { name: /Continue to Composition & Export/i })
        )

        expect(getByTestId("product-integration-card")).toBeTruthy()
        expect(getByTestId("compose-product-preview-thumb")).toBeTruthy()

        await act(async () => {
          await new Promise(resolve => setTimeout(resolve, 60))
        })
        expect(mockRenderAdCompositionToCanvas).toHaveBeenCalled()

        // Apply Large Hero Product preset in Step 4 -> Canvas preview updates with zero fetch calls
        mockRenderAdCompositionToCanvas.mockClear()
        fireEvent.click(getByText("Large Hero Product"))
        await act(async () => {
          await new Promise(resolve => setTimeout(resolve, 60))
        })
        expect(mockRenderAdCompositionToCanvas).toHaveBeenCalledWith(
          expect.objectContaining({
            styling: expect.objectContaining({
              productScale: 1.2,
              productTreatment: "pedestal-shadow"
            })
          }),
          expect.anything()
        )
        expect(global.fetch).toHaveBeenCalledTimes(2)

        // Remove product image in Step 4 -> renders without productImage
        mockRenderAdCompositionToCanvas.mockClear()
        fireEvent.click(getByText("Remove Image"))
        await act(async () => {
          await new Promise(resolve => setTimeout(resolve, 60))
        })
        expect(queryByTestId("compose-product-preview-thumb")).toBeNull()
        const latestRenderCall =
          mockRenderAdCompositionToCanvas.mock.calls[
            mockRenderAdCompositionToCanvas.mock.calls.length - 1
          ]
        expect(latestRenderCall?.[0]?.productImage).toBeUndefined()
      } finally {
        global.fetch = originalFetch
      }
    })
  })
})
