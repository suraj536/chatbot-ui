/**
 * @jest-environment node
 */

import { AdVisualGenerationError } from "@/lib/server/adcraft/generate-ad-visual"
import {
  bytesToBase64,
  detectRasterFormatFromBytes,
  generateCloudflareVisual,
  mapAdFormatToCloudflareDimensions,
  normalizeCloudflareImagePayload,
  resolveCloudflareEndpoint,
  validateCloudflareDimensions
} from "@/lib/server/adcraft/generate-cloudflare-visual"
import {
  AD_FORMAT_CLOUDFLARE_FLUX_MAP,
  AdVisualGenerationRequest,
  AdVisualGenerationRequestSchema,
  CLOUDFLARE_FLUX_MAX_DIMENSION,
  CLOUDFLARE_FLUX_MAX_PIXELS,
  CLOUDFLARE_FLUX_MIN_DIMENSION
} from "@/types/adcraft"

describe("Checkpoint 1 — Cloudflare Workers AI FLUX.2 Klein 9B Adapter & Contracts", () => {
  // Valid minimal raster signatures (PNG, JPEG, WebP)
  const pngBytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
  ])
  const jpegBytes = new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
    0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01
  ])
  const webpBytes = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00,
    0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20
  ])
  const gifBytes = new Uint8Array([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00
  ])
  const svgBytes = new TextEncoder().encode(
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
  )

  const pngBase64 = bytesToBase64(pngBytes)
  const jpegBase64 = bytesToBase64(jpegBytes)
  const webpBase64 = bytesToBase64(webpBytes)
  const gifBase64 = bytesToBase64(gifBytes)
  const svgBase64 = bytesToBase64(svgBytes)

  const validCloudflareRequest: AdVisualGenerationRequest = {
    provider: "cloudflare",
    backgroundPrompt:
      "Warm natural coffee studio table scene with golden rim lighting and uncluttered dark brown background space on the right.",
    format: "square",
    model: "@cf/black-forest-labs/flux-2-klein-9b"
  }

  // ==========================================================================
  // 1. MULTI-PROVIDER SCHEMA & DIMENSION VALIDATION
  // ==========================================================================
  describe("Schema & Dimension Validation", () => {
    it("accepts valid Cloudflare request and rejects provider/model or unsupported parameter mismatches", () => {
      expect(
        AdVisualGenerationRequestSchema.safeParse(validCloudflareRequest).success
      ).toBe(true)

      const mismatched = AdVisualGenerationRequestSchema.safeParse({
        provider: "cloudflare",
        backgroundPrompt: validCloudflareRequest.backgroundPrompt,
        format: "square",
        model: "stability-image-ultra"
      })
      expect(mismatched.success).toBe(false)

      const withNegativePrompt = AdVisualGenerationRequestSchema.safeParse({
        ...validCloudflareRequest,
        negativePrompt: "no mugs"
      })
      expect(withNegativePrompt.success).toBe(false)

      const withSeed = AdVisualGenerationRequestSchema.safeParse({
        ...validCloudflareRequest,
        seed: 42
      })
      expect(withSeed.success).toBe(false)
    })

    it("maps all 4 AdCraft formats to multiples-of-16 dimensions within <= 1 MP cost cap", () => {
      expect(mapAdFormatToCloudflareDimensions("square")).toEqual(
        AD_FORMAT_CLOUDFLARE_FLUX_MAP.square
      )
      expect(mapAdFormatToCloudflareDimensions("portrait")).toEqual(
        AD_FORMAT_CLOUDFLARE_FLUX_MAP.portrait
      )
      expect(mapAdFormatToCloudflareDimensions("story")).toEqual(
        AD_FORMAT_CLOUDFLARE_FLUX_MAP.story
      )
      expect(mapAdFormatToCloudflareDimensions("landscape")).toEqual(
        AD_FORMAT_CLOUDFLARE_FLUX_MAP.landscape
      )

      for (const format of ["square", "portrait", "story", "landscape"] as const) {
        const dims = mapAdFormatToCloudflareDimensions(format)
        expect(dims.width % 16).toBe(0)
        expect(dims.height % 16).toBe(0)
        expect(dims.width).toBeGreaterThanOrEqual(CLOUDFLARE_FLUX_MIN_DIMENSION)
        expect(dims.width).toBeLessThanOrEqual(CLOUDFLARE_FLUX_MAX_DIMENSION)
        expect(dims.height).toBeGreaterThanOrEqual(CLOUDFLARE_FLUX_MIN_DIMENSION)
        expect(dims.height).toBeLessThanOrEqual(CLOUDFLARE_FLUX_MAX_DIMENSION)
        expect(dims.width * dims.height).toBeLessThanOrEqual(CLOUDFLARE_FLUX_MAX_PIXELS)
      }
    })

    it("rejects non-integer, out-of-bounds, non-multiple-of-16, and > 1 MP dimensions", () => {
      expect(() => validateCloudflareDimensions(1024.5, 1024)).toThrow(
        AdVisualGenerationError
      )
      expect(() => validateCloudflareDimensions(128, 1024)).toThrow(
        "between 256 and 1920"
      )
      expect(() => validateCloudflareDimensions(2048, 512)).toThrow(
        "between 256 and 1920"
      )
      expect(() => validateCloudflareDimensions(1000, 1000)).toThrow(
        "multiples of 16"
      )
      expect(() => validateCloudflareDimensions(1280, 1024)).toThrow(
        "1 MP limit"
      )
    })

    it("builds official Cloudflare endpoint cleanly and rejects invalid account IDs or models", () => {
      expect(
        resolveCloudflareEndpoint(
          "acct_1234567890abcdef",
          "@cf/black-forest-labs/flux-2-klein-9b"
        )
      ).toBe(
        "https://api.cloudflare.com/client/v4/accounts/acct_1234567890abcdef/ai/run/@cf/black-forest-labs/flux-2-klein-9b"
      )

      expect(() => resolveCloudflareEndpoint("../evil")).toThrow(
        "account configuration is invalid"
      )
      expect(() =>
        resolveCloudflareEndpoint("acct_12345678", "bad-model" as any)
      ).toThrow("Unsupported Cloudflare visual model")
    })
  })

  // ==========================================================================
  // 2. SIGNATURE-BASED IMAGE FORMAT NORMALIZATION
  // ==========================================================================
  describe("Image Signature Detection & Normalization", () => {
    it("detects JPEG, PNG, and WebP from raw binary headers cleanly", () => {
      expect(detectRasterFormatFromBytes(jpegBytes)).toBe("jpeg")
      expect(detectRasterFormatFromBytes(pngBytes)).toBe("png")
      expect(detectRasterFormatFromBytes(webpBytes)).toBe("webp")
    })

    it("normalizes raw Base64 and optional data URI prefixes using binary magic bytes rather than MIME claims", () => {
      const jpegRes = normalizeCloudflareImagePayload(jpegBase64)
      expect(jpegRes.format).toBe("jpeg")
      expect(jpegRes.dataUrl).toBe(`data:image/jpeg;base64,${jpegBase64}`)

      const pngRes = normalizeCloudflareImagePayload(
        `data:image/png;base64,${pngBase64}`
      )
      expect(pngRes.format).toBe("png")
      expect(pngRes.dataUrl).toBe(`data:image/png;base64,${pngBase64}`)

      // Even if a wrapper labels JPEG bytes as data:image/png, binary signature takes precedence
      const mislabeledRes = normalizeCloudflareImagePayload(
        `data:image/png;base64,${jpegBase64}`
      )
      expect(mislabeledRes.format).toBe("jpeg")
      expect(mislabeledRes.dataUrl).toBe(`data:image/jpeg;base64,${jpegBase64}`)
    })

    it("rejects empty, malformed Base64, SVG, GIF, and corrupted payloads", () => {
      expect(() => normalizeCloudflareImagePayload("")).toThrow(
        "empty image result"
      )
      expect(() => normalizeCloudflareImagePayload("not-valid-b64!")).toThrow(
        "malformed Base64"
      )
      expect(() =>
        normalizeCloudflareImagePayload(`data:image/svg+xml;base64,${svgBase64}`)
      ).toThrow("unsupported image MIME type")
      expect(() => normalizeCloudflareImagePayload(svgBase64)).toThrow(
        "unsupported vector or markup format"
      )
      expect(() => normalizeCloudflareImagePayload(gifBase64)).toThrow(
        "unsupported or unrecognized image format"
      )
      expect(() =>
        detectRasterFormatFromBytes(new Uint8Array([0xff, 0xd8]))
      ).toThrow("incomplete or corrupted")
    })
  })

  // ==========================================================================
  // 3. CLOUDFLARE REST EXECUTION, MULTIPART PAYLOAD & ERROR SANITIZATION
  // ==========================================================================
  describe("generateCloudflareVisual Service", () => {
    it("throws sanitized 400 error if credentials are missing", async () => {
      await expect(
        generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: "",
          apiToken: "cf-token-secret"
        })
      ).rejects.toThrow("Cloudflare Workers AI credentials are not configured")

      await expect(
        generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: "acct_1234567890abcdef",
          apiToken: "  "
        })
      ).rejects.toThrow("Cloudflare Workers AI credentials are not configured")
    })

    it("sends multipart FormData with prompt, width, height (no negative_prompt or seed) and returns normalized JPEG", async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        text: async () =>
          JSON.stringify({
            success: true,
            errors: [],
            messages: [],
            result: { image: jpegBase64 }
          })
      })

      const result = await generateCloudflareVisual({
        request: {
          ...validCloudflareRequest,
          format: "landscape",
          negativePrompt: "should never be sent",
          seed: 999
        },
        accountId: "acct_1234567890abcdef",
        apiToken: "super-secret-cf-token",
        fetchFn: mockFetch as any
      })

      expect(mockFetch).toHaveBeenCalledTimes(1)
      const [url, init] = mockFetch.mock.calls[0]
      expect(url).toBe(
        "https://api.cloudflare.com/client/v4/accounts/acct_1234567890abcdef/ai/run/@cf/black-forest-labs/flux-2-klein-9b"
      )
      expect(init.method).toBe("POST")
      expect(init.headers["Authorization"]).toBe("Bearer super-secret-cf-token")
      expect(init.headers["Content-Type"]).toBeUndefined()

      const sentForm = init.body as FormData
      expect(sentForm).toBeInstanceOf(FormData)
      expect(sentForm.get("prompt")).toBe(validCloudflareRequest.backgroundPrompt)
      expect(sentForm.get("width")).toBe("1344")
      expect(sentForm.get("height")).toBe("704")
      expect(sentForm.get("negative_prompt")).toBeNull()
      expect(sentForm.get("seed")).toBeNull()
      expect(sentForm.get("steps")).toBeNull()

      expect(result.format).toBe("jpeg")
      expect(result.dataUrl).toBe(`data:image/jpeg;base64,${jpegBase64}`)
      expect(result.width).toBe(1344)
      expect(result.height).toBe(704)
      expect(result.seed).toBeUndefined()
    })

    it("detects PNG and WebP JSON results as well as binary image/png responses", async () => {
      const pngFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        text: async () =>
          JSON.stringify({
            success: true,
            result: { image: pngBase64 }
          })
      })
      const pngRes = await generateCloudflareVisual({
        request: validCloudflareRequest,
        accountId: "acct_1234567890abcdef",
        apiToken: "tok",
        fetchFn: pngFetch as any
      })
      expect(pngRes.format).toBe("png")
      expect(pngRes.dataUrl).toBe(`data:image/png;base64,${pngBase64}`)

      const webpFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        text: async () =>
          JSON.stringify({
            success: true,
            result: { image: webpBase64 }
          })
      })
      const webpRes = await generateCloudflareVisual({
        request: validCloudflareRequest,
        accountId: "acct_1234567890abcdef",
        apiToken: "tok",
        fetchFn: webpFetch as any
      })
      expect(webpRes.format).toBe("webp")

      const binaryFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => "image/png" },
        arrayBuffer: async () => pngBytes.buffer
      })
      const binRes = await generateCloudflareVisual({
        request: validCloudflareRequest,
        accountId: "acct_1234567890abcdef",
        apiToken: "tok",
        fetchFn: binaryFetch as any
      })
      expect(binRes.format).toBe("png")
      expect(binRes.dataUrl).toBe(`data:image/png;base64,${pngBase64}`)
    })

    it("sanitizes HTTP 429 quota, 401 auth, 503 outage, malformed JSON, and success=false errors without leaking secrets", async () => {
      const consoleErrorSpy = jest
        .spyOn(console, "error")
        .mockImplementation(() => {})

      const secretAccount = "acct_very_secret_987654"
      const secretToken = "cf_token_very_secret_xyz"

      // 429 quota error
      const quotaFetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 429,
        statusText: "Too Many Requests",
        headers: { get: () => "application/json" },
        text: async () =>
          JSON.stringify({
            success: false,
            errors: [{ code: 3036, message: `Daily Neuron quota exceeded for ${secretAccount}` }]
          })
      })

      await expect(
        generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: secretAccount,
          apiToken: secretToken,
          fetchFn: quotaFetch as any
        })
      ).rejects.toMatchObject({
        status: 429,
        code: "RATE_LIMIT_OR_CREDITS_EXHAUSTED"
      })
      expect(quotaFetch).toHaveBeenCalledTimes(1) // No automatic retry

      // 401 auth error
      const authFetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        headers: { get: () => "application/json" },
        text: async () =>
          JSON.stringify({
            success: false,
            errors: [{ code: 10000, message: `Invalid token ${secretToken}` }]
          })
      })

      try {
        await generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: secretAccount,
          apiToken: secretToken,
          fetchFn: authFetch as any
        })
        fail("Expected auth error")
      } catch (err: any) {
        expect(err).toBeInstanceOf(AdVisualGenerationError)
        expect(err.status).toBe(400)
        expect(err.code).toBe("INVALID_API_KEY_OR_REQUEST")
        expect(err.message).not.toContain(secretAccount)
        expect(err.message).not.toContain(secretToken)
      }

      // 503 outage
      const outageFetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        headers: { get: () => "text/plain" },
        text: async () => "Upstream error"
      })
      await expect(
        generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: secretAccount,
          apiToken: secretToken,
          fetchFn: outageFetch as any
        })
      ).rejects.toMatchObject({
        status: 502,
        code: "UPSTREAM_SERVICE_UNAVAILABLE"
      })

      // 200 malformed JSON
      const htmlFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        text: async () => "<html>Bad Gateway</html>"
      })
      await expect(
        generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: secretAccount,
          apiToken: secretToken,
          fetchFn: htmlFetch as any
        })
      ).rejects.toMatchObject({
        status: 502,
        code: "MALFORMED_AI_RESPONSE"
      })

      // 200 success: false with quota text
      const quotaPayloadFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        text: async () =>
          JSON.stringify({
            success: false,
            errors: [{ code: 4006, message: "Free allocation neurons limit reached" }]
          })
      })
      await expect(
        generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: secretAccount,
          apiToken: secretToken,
          fetchFn: quotaPayloadFetch as any
        })
      ).rejects.toMatchObject({
        status: 429,
        code: "RATE_LIMIT_OR_CREDITS_EXHAUSTED"
      })

      const loggedText = JSON.stringify(consoleErrorSpy.mock.calls)
      expect(loggedText).not.toContain(secretAccount)
      expect(loggedText).not.toContain(secretToken)
      consoleErrorSpy.mockRestore()
    })

    it("handles abort/timeout cleanly with 504 TIMEOUT and network errors with 502", async () => {
      const abortErr = new Error("Aborted")
      abortErr.name = "AbortError"
      const timeoutFetch = jest.fn().mockRejectedValue(abortErr)

      await expect(
        generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: "acct_1234567890abcdef",
          apiToken: "cf-tok",
          fetchFn: timeoutFetch as any
        })
      ).rejects.toMatchObject({
        status: 504,
        code: "TIMEOUT"
      })

      const netFetch = jest
        .fn()
        .mockRejectedValue(new Error("connect ECONNREFUSED"))
      await expect(
        generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: "acct_1234567890abcdef",
          apiToken: "cf-tok",
          fetchFn: netFetch as any
        })
      ).rejects.toMatchObject({
        status: 502,
        code: "UPSTREAM_NETWORK_ERROR"
      })
    })
  })

  // ==========================================================================
  // 5. PHASE 5.3 — CLOUDFLARE RELIABILITY, TIMEOUTS & CREDENTIAL HYGIENE
  // ==========================================================================
  describe("Phase 5.3 — Cloudflare Visual Timeout, Hygiene & Error Classification", () => {
    it("trims whitespace from accountId and apiToken before calling endpoint", async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        text: async () =>
          JSON.stringify({
            success: true,
            result: { image: pngBase64 },
            errors: []
          })
      })

      await generateCloudflareVisual({
        request: validCloudflareRequest,
        accountId: "  acct_trimmed_123456  ",
        apiToken: "\t cf-trimmed-token \n",
        fetchFn: mockFetch as any
      })

      expect(mockFetch).toHaveBeenCalledTimes(1)
      expect(mockFetch.mock.calls[0][0]).toContain("/accounts/acct_trimmed_123456/")
      expect(mockFetch.mock.calls[0][1].headers.Authorization).toBe(
        "Bearer cf-trimmed-token"
      )
    })

    it("rejects whitespace-only credentials and malformed newline/space tokens without calling fetch", async () => {
      const mockFetch = jest.fn()

      await expect(
        generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: "acct_1234567890abcdef",
          apiToken: "   \t  ",
          fetchFn: mockFetch as any
        })
      ).rejects.toMatchObject({
        status: 400,
        code: "MISSING_API_KEY"
      })

      await expect(
        generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: "acct_1234567890abcdef",
          apiToken: "cf-tok\nX-Inject: 1",
          fetchFn: mockFetch as any
        })
      ).rejects.toMatchObject({
        status: 400,
        code: "INVALID_API_KEY_OR_REQUEST"
      })

      expect(mockFetch).not.toHaveBeenCalled()
    })

    it("times out stalled binary arrayBuffer and JSON text bodies with 504 TIMEOUT and cancels streams", async () => {
      const binaryCancel = jest.fn().mockResolvedValue(undefined)
      const binaryHangFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => "image/png" },
        body: { cancel: binaryCancel },
        arrayBuffer: () => new Promise<ArrayBuffer>(() => {})
      })

      await expect(
        generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: "acct_1234567890abcdef",
          apiToken: "cf-tok",
          fetchFn: binaryHangFetch as any,
          timeoutMs: 25
        })
      ).rejects.toMatchObject({
        status: 504,
        code: "TIMEOUT"
      })
      expect(binaryCancel).toHaveBeenCalledTimes(1)

      const jsonCancel = jest.fn().mockResolvedValue(undefined)
      const jsonHangFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        body: { cancel: jsonCancel },
        text: () => new Promise<string>(() => {})
      })

      await expect(
        generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: "acct_1234567890abcdef",
          apiToken: "cf-tok",
          fetchFn: jsonHangFetch as any,
          timeoutMs: 25
        })
      ).rejects.toMatchObject({
        status: 504,
        code: "TIMEOUT"
      })
      expect(jsonCancel).toHaveBeenCalledTimes(1)
    })

    it("classifies HTTP 400 prompt errors as INVALID_REQUEST and 408/504 as 504 TIMEOUT", async () => {
      const badParamFetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 400,
        statusText: "Bad Request",
        headers: { get: () => "application/json" },
        text: async () =>
          JSON.stringify({
            success: false,
            errors: [{ code: 7000, message: "Prompt character limit exceeded" }]
          })
      })

      await expect(
        generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: "acct_1234567890abcdef",
          apiToken: "cf-tok",
          fetchFn: badParamFetch as any
        })
      ).rejects.toMatchObject({
        status: 400,
        code: "INVALID_REQUEST"
      })

      const gatewayTimeoutFetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 504,
        statusText: "Gateway Timeout",
        headers: { get: () => "text/plain" },
        text: async () => "Timed out"
      })

      await expect(
        generateCloudflareVisual({
          request: validCloudflareRequest,
          accountId: "acct_1234567890abcdef",
          apiToken: "cf-tok",
          fetchFn: gatewayTimeoutFetch as any
        })
      ).rejects.toMatchObject({
        status: 504,
        code: "TIMEOUT"
      })
    })
  })
})
