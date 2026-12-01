/**
 * @jest-environment node
 */

import { POST } from "@/app/api/adcraft/generate-visual/route"
import { AdVisualGenerationError } from "@/lib/server/adcraft/generate-ad-visual"
import * as ssrModule from "@supabase/ssr"

// Mock dependencies
jest.mock("@supabase/ssr")
jest.mock("next/headers", () => ({
  cookies: jest.fn(() => ({
    get: jest.fn()
  }))
}))

const mockGenerateAdvertisingVisual = jest.fn()
jest.mock("../../lib/server/adcraft/generate-ad-visual", () => {
  const actual = jest.requireActual("../../lib/server/adcraft/generate-ad-visual")
  return {
    ...actual,
    generateAdvertisingVisual: (...args: any[]) => mockGenerateAdvertisingVisual(...args)
  }
})

const mockGenerateCloudflareVisual = jest.fn()
jest.mock("../../lib/server/adcraft/generate-cloudflare-visual", () => {
  const actual = jest.requireActual(
    "../../lib/server/adcraft/generate-cloudflare-visual"
  )
  return {
    ...actual,
    generateCloudflareVisual: (...args: any[]) => mockGenerateCloudflareVisual(...args)
  }
})

describe("POST /api/adcraft/generate-visual API Route", () => {
  const mockUser = { id: "user-456", email: "creator@adcraft.ai" }
  const mockProfile = {
    user_id: "user-456",
    stability_api_key: "test-stability-key-123"
  }

  const validRequestBody = {
    backgroundPrompt:
      "A serene minimalist wooden table with soft morning sunshine beaming through high windows, airy modern architectural kitchen background, clean negative space in center for product placement, commercial studio lighting, no text, no words",
    format: "square",
    model: "stability-image-ultra"
  }

  const mockBase64Image =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

  const mockGeneratedVisual = {
    base64: mockBase64Image,
    dataUrl: `data:image/webp;base64,${mockBase64Image}`,
    format: "webp" as const,
    aspectRatio: "1:1",
    finishReason: "SUCCESS",
    seed: 987654
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("returns 400 when request body contains invalid JSON", async () => {
    const invalidRequest = {
      json: jest.fn().mockRejectedValue(new Error("SyntaxError: Unexpected token"))
    } as unknown as Request

    const response = await POST(invalidRequest)
    expect(response.status).toBe(400)
    const json = await response.json()
    expect(json.code).toBe("INVALID_JSON")
  })

  it("returns 401 when request is unauthenticated (no Supabase session)", async () => {
    const mockSupabase = {
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: null },
          error: new Error("No session found")
        })
      }
    }
    ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

    const request = {
      json: jest.fn().mockResolvedValue(validRequestBody)
    } as unknown as Request

    const response = await POST(request)
    expect(response.status).toBe(401)
    const json = await response.json()
    expect(json.code).toBe("UNAUTHENTICATED")
  })

  it("returns 404 when user profile cannot be found in database", async () => {
    const mockSupabase = {
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: mockUser },
          error: null
        })
      },
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: null, error: null })
      })
    }
    ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

    const request = {
      json: jest.fn().mockResolvedValue(validRequestBody)
    } as unknown as Request

    const response = await POST(request)
    expect(response.status).toBe(404)
    const json = await response.json()
    expect(json.code).toBe("PROFILE_NOT_FOUND")
  })

  it("returns 400 when Stability AI API key is not configured", async () => {
    const profileWithoutKey = { ...mockProfile, stability_api_key: "" }
    const originalEnvKey = process.env.STABILITY_API_KEY
    delete process.env.STABILITY_API_KEY

    const mockSupabase = {
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: mockUser },
          error: null
        })
      },
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: profileWithoutKey, error: null })
      })
    }
    ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

    const request = {
      json: jest.fn().mockResolvedValue(validRequestBody)
    } as unknown as Request

    const response = await POST(request)
    expect(response.status).toBe(400)
    const json = await response.json()
    expect(json.code).toBe("MISSING_API_KEY")

    if (originalEnvKey) {
      process.env.STABILITY_API_KEY = originalEnvKey
    }
  })

  it("returns 400 when input validation fails (backgroundPrompt too short)", async () => {
    const mockSupabase = {
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: mockUser },
          error: null
        })
      },
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: mockProfile, error: null })
      })
    }
    ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

    const invalidBody = { ...validRequestBody, backgroundPrompt: "No" }
    const request = {
      json: jest.fn().mockResolvedValue(invalidBody)
    } as unknown as Request

    const response = await POST(request)
    expect(response.status).toBe(400)
    const json = await response.json()
    expect(json.code).toBe("VALIDATION_FAILED")
    expect(json.message).toContain("at least 5 characters")
  })

  it("returns 400 when model ID is not supported", async () => {
    const mockSupabase = {
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: mockUser },
          error: null
        })
      },
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: mockProfile, error: null })
      })
    }
    ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

    const invalidModelBody = {
      ...validRequestBody,
      model: "midjourney-v6"
    }
    const request = {
      json: jest.fn().mockResolvedValue(invalidModelBody)
    } as unknown as Request

    const response = await POST(request)
    expect(response.status).toBe(400)
    const json = await response.json()
    expect(json.code).toBe("VALIDATION_FAILED")
    expect(json.message).toContain("Model must be one of")
  })

  it("returns 403 when user is not authorized to access the provided workspaceId", async () => {
    const targetWorkspaceId = "22222222-3333-4444-5555-666666666666"

    const mockSupabase = {
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: mockUser },
          error: null
        })
      },
      from: jest.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValue({ data: mockProfile, error: null })
          }
        }
        if (table === "workspaces") {
          return {
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            // Workspace owned by someone else!
            maybeSingle: jest.fn().mockResolvedValue({
              data: { id: targetWorkspaceId, user_id: "other-user-999" },
              error: null
            })
          }
        }
        return {}
      })
    }
    ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

    const requestWithWorkspace = {
      ...validRequestBody,
      workspaceId: targetWorkspaceId
    }

    const request = {
      json: jest.fn().mockResolvedValue(requestWithWorkspace)
    } as unknown as Request

    const response = await POST(request)
    expect(response.status).toBe(403)
    const json = await response.json()
    expect(json.code).toBe("FORBIDDEN_WORKSPACE")
  })

  it("returns 200 with structured visual response and verifies minimized profile select", async () => {
    const mockSelect = jest.fn().mockReturnThis()
    const mockSupabase = {
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: mockUser },
          error: null
        })
      },
      from: jest.fn().mockReturnValue({
        select: mockSelect,
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: mockProfile, error: null })
      })
    }
    ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

    mockGenerateAdvertisingVisual.mockResolvedValue(mockGeneratedVisual)

    const request = {
      json: jest.fn().mockResolvedValue(validRequestBody)
    } as unknown as Request

    const response = await POST(request)
    expect(response.status).toBe(200)

    // Verify minimal profile query (only stability_api_key requested)
    expect(mockSelect).toHaveBeenCalledWith("stability_api_key")

    const json = await response.json()
    expect(json.success).toBe(true)
    expect(json.data.image.base64).toBe(mockGeneratedVisual.base64)
    expect(json.data.image.dataUrl).toBe(mockGeneratedVisual.dataUrl)
    expect(json.data.format.name).toBe("square")
    expect(json.data.format.width).toBe(1080)
    expect(json.data.format.height).toBe(1080)
    expect(json.data.format.stabilityAspectRatio).toBe("1:1")
    expect(json.data.metadata.model).toBe("stability-image-ultra")
  })

  it("propagates sanitized AdVisualGenerationError status and message on upstream failure", async () => {
    const mockSupabase = {
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: mockUser },
          error: null
        })
      },
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: mockProfile, error: null })
      })
    }
    ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

    mockGenerateAdvertisingVisual.mockRejectedValue(
      new AdVisualGenerationError(
        "Stability AI rate limit reached or credits exhausted. Please verify your Stability account balance or try again later.",
        429,
        "RATE_LIMIT_OR_CREDITS_EXHAUSTED"
      )
    )

    const request = {
      json: jest.fn().mockResolvedValue(validRequestBody)
    } as unknown as Request

    const response = await POST(request)
    expect(response.status).toBe(429)
    const json = await response.json()
    expect(json.code).toBe("RATE_LIMIT_OR_CREDITS_EXHAUSTED")
    expect(json.message).toContain("rate limit reached or credits exhausted")
  })

  // ==========================================================================
  // CHECKPOINT 1 — MULTI-PROVIDER CLOUDFLARE WORKERS AI DISPATCH TESTS
  // ==========================================================================
  describe("Cloudflare Workers AI Multi-Provider Dispatch", () => {
    const validCloudflareBody = {
      provider: "cloudflare" as const,
      backgroundPrompt:
        "Warm minimalist oak table bathed in natural sunlight with dark espresso studio tones and clean negative space on the right.",
      format: "square" as const,
      model: "@cf/black-forest-labs/flux-2-klein-9b" as const
    }

    const originalAccountId = process.env.CLOUDFLARE_ACCOUNT_ID
    const originalApiToken = process.env.CLOUDFLARE_API_TOKEN

    afterEach(() => {
      if (originalAccountId !== undefined) {
        process.env.CLOUDFLARE_ACCOUNT_ID = originalAccountId
      } else {
        delete process.env.CLOUDFLARE_ACCOUNT_ID
      }

      if (originalApiToken !== undefined) {
        process.env.CLOUDFLARE_API_TOKEN = originalApiToken
      } else {
        delete process.env.CLOUDFLARE_API_TOKEN
      }
    })

    it("returns 400 MISSING_API_KEY without exposing env var names when Cloudflare server credentials are missing", async () => {
      delete process.env.CLOUDFLARE_ACCOUNT_ID
      delete process.env.CLOUDFLARE_API_TOKEN

      const mockSupabase = {
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: mockUser },
            error: null
          })
        }
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

      const request = {
        json: jest.fn().mockResolvedValue(validCloudflareBody)
      } as unknown as Request

      const response = await POST(request)
      expect(response.status).toBe(400)
      const json = await response.json()
      expect(json.code).toBe("MISSING_API_KEY")
      expect(json.message).toContain("Cloudflare Workers AI credentials are not configured")
      expect(json.message).not.toContain("CLOUDFLARE_ACCOUNT_ID")
      expect(json.message).not.toContain("CLOUDFLARE_API_TOKEN")
      expect(mockGenerateCloudflareVisual).not.toHaveBeenCalled()
    })

    it("keeps Stability AI unaffected when Cloudflare credentials are missing", async () => {
      delete process.env.CLOUDFLARE_ACCOUNT_ID
      delete process.env.CLOUDFLARE_API_TOKEN

      const mockSupabase = {
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: mockUser },
            error: null
          })
        },
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          single: jest.fn().mockResolvedValue({ data: mockProfile, error: null })
        })
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)
      mockGenerateAdvertisingVisual.mockResolvedValue(mockGeneratedVisual)

      const request = {
        json: jest.fn().mockResolvedValue(validRequestBody)
      } as unknown as Request

      const response = await POST(request)
      expect(response.status).toBe(200)
      expect(mockGenerateAdvertisingVisual).toHaveBeenCalledTimes(1)
      expect(mockGenerateCloudflareVisual).not.toHaveBeenCalled()
    })

    it("dispatches Cloudflare request cleanly without requiring Stability profile key and enforces workspace authorization", async () => {
      process.env.CLOUDFLARE_ACCOUNT_ID = "acct_cf_test_987654321"
      process.env.CLOUDFLARE_API_TOKEN = "cf_secret_token_987654321"

      const mockFrom = jest.fn((table: string) => {
        if (table === "workspaces") {
          return {
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            maybeSingle: jest.fn().mockResolvedValue({
              data: { id: "11111111-2222-4333-8444-555555555555", user_id: mockUser.id },
              error: null
            })
          }
        }
        throw new Error(`Unexpected table query: ${table}`)
      })

      const mockSupabase = {
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: mockUser },
            error: null
          })
        },
        from: mockFrom
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

      const mockJpegVisual = {
        base64: mockBase64Image,
        dataUrl: `data:image/jpeg;base64,${mockBase64Image}`,
        format: "jpeg" as const,
        aspectRatio: "1:1",
        finishReason: "SUCCESS",
        width: 1024,
        height: 1024
      }
      mockGenerateCloudflareVisual.mockResolvedValue(mockJpegVisual)

      const request = {
        json: jest.fn().mockResolvedValue({
          ...validCloudflareBody,
          workspaceId: "11111111-2222-4333-8444-555555555555"
        })
      } as unknown as Request

      const response = await POST(request)
      expect(response.status).toBe(200)

      // Profiles table should not be queried for Cloudflare requests
      expect(mockFrom).not.toHaveBeenCalledWith("profiles")
      expect(mockFrom).toHaveBeenCalledWith("workspaces")

      expect(mockGenerateCloudflareVisual).toHaveBeenCalledWith({
        request: expect.objectContaining({
          provider: "cloudflare",
          backgroundPrompt: validCloudflareBody.backgroundPrompt,
          format: "square",
          model: "@cf/black-forest-labs/flux-2-klein-9b"
        }),
        accountId: "acct_cf_test_987654321",
        apiToken: "cf_secret_token_987654321",
        modelId: "@cf/black-forest-labs/flux-2-klein-9b"
      })
      expect(mockGenerateAdvertisingVisual).not.toHaveBeenCalled()

      const json = await response.json()
      expect(json.success).toBe(true)
      expect(json.data.image.format).toBe("jpeg")
      expect(json.data.image.dataUrl).toBe(`data:image/jpeg;base64,${mockBase64Image}`)
      expect(json.data.format.generatedWidth).toBe(1024)
      expect(json.data.format.generatedHeight).toBe(1024)
      expect(json.data.metadata.provider).toBe("cloudflare")
      expect(json.data.metadata.model).toBe("@cf/black-forest-labs/flux-2-klein-9b")
    })

    it("rejects mismatched provider/model or unsupported Cloudflare parameters at route validation", async () => {
      process.env.CLOUDFLARE_ACCOUNT_ID = "acct_cf_test_987654321"
      process.env.CLOUDFLARE_API_TOKEN = "cf_secret_token_987654321"

      const mockSupabase = {
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: mockUser },
            error: null
          })
        }
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

      const mismatchReq = {
        json: jest.fn().mockResolvedValue({
          ...validCloudflareBody,
          model: "stability-image-ultra"
        })
      } as unknown as Request
      const mismatchRes = await POST(mismatchReq)
      expect(mismatchRes.status).toBe(400)
      expect((await mismatchRes.json()).code).toBe("VALIDATION_FAILED")

      const unsupportedSeedReq = {
        json: jest.fn().mockResolvedValue({
          ...validCloudflareBody,
          seed: 42
        })
      } as unknown as Request
      const unsupportedSeedRes = await POST(unsupportedSeedReq)
      expect(unsupportedSeedRes.status).toBe(400)
      expect((await unsupportedSeedRes.json()).code).toBe("VALIDATION_FAILED")

      const unsupportedNegReq = {
        json: jest.fn().mockResolvedValue({
          ...validCloudflareBody,
          negativePrompt: "no text"
        })
      } as unknown as Request
      const unsupportedNegRes = await POST(unsupportedNegReq)
      expect(unsupportedNegRes.status).toBe(400)
      expect((await unsupportedNegRes.json()).code).toBe("VALIDATION_FAILED")
    })

    it("propagates sanitized Cloudflare AdVisualGenerationError status and message", async () => {
      process.env.CLOUDFLARE_ACCOUNT_ID = "acct_cf_test_987654321"
      process.env.CLOUDFLARE_API_TOKEN = "cf_secret_token_987654321"

      const mockSupabase = {
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: mockUser },
            error: null
          })
        }
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

      mockGenerateCloudflareVisual.mockRejectedValue(
        new AdVisualGenerationError(
          "Cloudflare Workers AI rate limit reached or free daily Neuron quota exhausted. Please try again later.",
          429,
          "RATE_LIMIT_OR_CREDITS_EXHAUSTED"
        )
      )

      const request = {
        json: jest.fn().mockResolvedValue(validCloudflareBody)
      } as unknown as Request

      const response = await POST(request)
      expect(response.status).toBe(429)
      const json = await response.json()
      expect(json.code).toBe("RATE_LIMIT_OR_CREDITS_EXHAUSTED")
      expect(json.message).toContain("Neuron quota exhausted")
    })
  })

  // ==========================================================================
  // PHASE 5.3 — ROUTE CREDENTIAL HYGIENE, DB FALLBACK & CORRELATION DIAGNOSTICS
  // ==========================================================================
  describe("Phase 5.3 — Route Credential Hygiene, Profile Lookup & Correlation Diagnostics", () => {
    const originalStabilityKey = process.env.STABILITY_API_KEY
    const originalCfAccountId = process.env.CLOUDFLARE_ACCOUNT_ID
    const originalCfApiToken = process.env.CLOUDFLARE_API_TOKEN

    afterEach(() => {
      if (originalStabilityKey !== undefined) {
        process.env.STABILITY_API_KEY = originalStabilityKey
      } else {
        delete process.env.STABILITY_API_KEY
      }
      if (originalCfAccountId !== undefined) {
        process.env.CLOUDFLARE_ACCOUNT_ID = originalCfAccountId
      } else {
        delete process.env.CLOUDFLARE_ACCOUNT_ID
      }
      if (originalCfApiToken !== undefined) {
        process.env.CLOUDFLARE_API_TOKEN = originalCfApiToken
      } else {
        delete process.env.CLOUDFLARE_API_TOKEN
      }
    })

    it("returns X-Request-Id header on 200 OK and matching X-Request-Id + requestId on error responses", async () => {
      const mockSupabase = {
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: mockUser },
            error: null
          })
        },
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          single: jest.fn().mockResolvedValue({ data: mockProfile, error: null })
        })
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)
      mockGenerateAdvertisingVisual.mockResolvedValue(mockGeneratedVisual)

      const okRes = await POST({
        json: jest.fn().mockResolvedValue(validRequestBody)
      } as unknown as Request)
      expect(okRes.status).toBe(200)
      const okRequestId = okRes.headers.get("X-Request-Id")
      expect(okRequestId).toBeTruthy()

      mockGenerateAdvertisingVisual.mockRejectedValue(
        new AdVisualGenerationError(
          "Stability AI service is temporarily unavailable.",
          502,
          "UPSTREAM_SERVICE_UNAVAILABLE"
        )
      )
      const errRes = await POST({
        json: jest.fn().mockResolvedValue(validRequestBody)
      } as unknown as Request)
      expect(errRes.status).toBe(502)
      const errHeaderId = errRes.headers.get("X-Request-Id")
      const errJson = await errRes.json()
      expect(errHeaderId).toBeTruthy()
      expect(errJson.requestId).toBe(errHeaderId)
    })

    it("returns 503 PROFILE_LOOKUP_FAILED on Supabase DB error without env key, preserves 404 on PGRST116, and falls back to env when DB fails", async () => {
      delete process.env.STABILITY_API_KEY
      const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {})

      const dbErrSupabase = {
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: mockUser },
            error: null
          })
        },
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          single: jest.fn().mockResolvedValue({
            data: null,
            error: {
              code: "XX000",
              message: "connection refused at https://db.internal/pg"
            }
          })
        })
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(dbErrSupabase)

      const failRes = await POST({
        json: jest.fn().mockResolvedValue(validRequestBody)
      } as unknown as Request)
      expect(failRes.status).toBe(503)
      const failJson = await failRes.json()
      expect(failJson.code).toBe("PROFILE_LOOKUP_FAILED")
      expect(failJson.requestId).toBeTruthy()

      // When env key exists, DB outage falls back gracefully to trimmed env key
      process.env.STABILITY_API_KEY = "  sk-env-stability-fallback  "
      mockGenerateAdvertisingVisual.mockResolvedValue(mockGeneratedVisual)

      const fallbackRes = await POST({
        json: jest.fn().mockResolvedValue(validRequestBody)
      } as unknown as Request)
      expect(fallbackRes.status).toBe(200)
      expect(mockGenerateAdvertisingVisual).toHaveBeenCalledWith(
        expect.objectContaining({ apiKey: "sk-env-stability-fallback" })
      )

      // PGRST116 (missing profile row) still returns 404 PROFILE_NOT_FOUND
      const missingRowSupabase = {
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: mockUser },
            error: null
          })
        },
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          single: jest.fn().mockResolvedValue({
            data: null,
            error: { code: "PGRST116", message: "Results contain 0 rows" }
          })
        })
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(missingRowSupabase)

      const notFoundRes = await POST({
        json: jest.fn().mockResolvedValue(validRequestBody)
      } as unknown as Request)
      expect(notFoundRes.status).toBe(404)
      expect((await notFoundRes.json()).code).toBe("PROFILE_NOT_FOUND")

      const logged = JSON.stringify(consoleErrorSpy.mock.calls)
      expect(logged).not.toContain("sk-env-stability-fallback")
      expect(logged).not.toContain("https://db.internal")
      consoleErrorSpy.mockRestore()
    })

    it("falls back when Stability profile key is whitespace-only, trims valid keys, and rejects malformed keys without invoking upstream", async () => {
      process.env.STABILITY_API_KEY = "  sk-env-stability-clean  "
      mockGenerateAdvertisingVisual.mockResolvedValue(mockGeneratedVisual)

      // Whitespace-only profile key must not shadow env fallback
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue({
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: mockUser }, error: null })
        },
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          single: jest.fn().mockResolvedValue({
            data: { ...mockProfile, stability_api_key: "   \t  " },
            error: null
          })
        })
      })

      const wsFallbackRes = await POST({
        json: jest.fn().mockResolvedValue(validRequestBody)
      } as unknown as Request)
      expect(wsFallbackRes.status).toBe(200)
      expect(mockGenerateAdvertisingVisual).toHaveBeenCalledWith(
        expect.objectContaining({ apiKey: "sk-env-stability-clean" })
      )

      // Profile key with outer whitespace trims cleanly
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue({
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: mockUser }, error: null })
        },
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          single: jest.fn().mockResolvedValue({
            data: { ...mockProfile, stability_api_key: "  sk-profile-trimmed \t " },
            error: null
          })
        })
      })

      const trimmedRes = await POST({
        json: jest.fn().mockResolvedValue(validRequestBody)
      } as unknown as Request)
      expect(trimmedRes.status).toBe(200)
      expect(mockGenerateAdvertisingVisual).toHaveBeenLastCalledWith(
        expect.objectContaining({ apiKey: "sk-profile-trimmed" })
      )

      // Malformed profile key with embedded newline rejects immediately without upstream call
      mockGenerateAdvertisingVisual.mockClear()
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue({
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: mockUser }, error: null })
        },
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          single: jest.fn().mockResolvedValue({
            data: { ...mockProfile, stability_api_key: "sk-bad\nX-Inject: 1" },
            error: null
          })
        })
      })

      const malformedRes = await POST({
        json: jest.fn().mockResolvedValue(validRequestBody)
      } as unknown as Request)
      expect(malformedRes.status).toBe(400)
      expect((await malformedRes.json()).code).toBe("INVALID_API_KEY_OR_REQUEST")
      expect(mockGenerateAdvertisingVisual).not.toHaveBeenCalled()
    })

    it("trims Cloudflare env credentials, rejects whitespace-only/malformed Cloudflare credentials, and redacts secrets on unexpected errors", async () => {
      const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const cfBody = {
        provider: "cloudflare" as const,
        backgroundPrompt:
          "Warm minimalist oak table bathed in natural sunlight with dark espresso studio tones and clean negative space on the right.",
        format: "square" as const,
        model: "@cf/black-forest-labs/flux-2-klein-9b" as const
      }

      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue({
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: mockUser }, error: null })
        }
      })

      // Whitespace-only -> 400 MISSING_API_KEY
      process.env.CLOUDFLARE_ACCOUNT_ID = "   "
      process.env.CLOUDFLARE_API_TOKEN = "\t\n"
      const missingRes = await POST({
        json: jest.fn().mockResolvedValue(cfBody)
      } as unknown as Request)
      expect(missingRes.status).toBe(400)
      expect((await missingRes.json()).code).toBe("MISSING_API_KEY")

      // Malformed token -> 400 INVALID_API_KEY_OR_REQUEST without invoking adapter
      process.env.CLOUDFLARE_ACCOUNT_ID = "acct_cf_test_valid_123"
      process.env.CLOUDFLARE_API_TOKEN = "cf_tok\nheader"
      const malformedRes = await POST({
        json: jest.fn().mockResolvedValue(cfBody)
      } as unknown as Request)
      expect(malformedRes.status).toBe(400)
      expect((await malformedRes.json()).code).toBe("INVALID_API_KEY_OR_REQUEST")
      expect(mockGenerateCloudflareVisual).not.toHaveBeenCalled()

      // Trimmed credentials pass cleanly, and any unexpected exception echoing token/URL is sanitized
      const secretAccount = "acct_cf_secret_trimmed_777"
      const secretToken = "cf_secret_token_trimmed_888"
      process.env.CLOUDFLARE_ACCOUNT_ID = `  ${secretAccount}  `
      process.env.CLOUDFLARE_API_TOKEN = `\t${secretToken}\n`
      mockGenerateCloudflareVisual.mockRejectedValue(
        new Error(`Boom Bearer ${secretToken} acct ${secretAccount} https://cf.internal/fail`)
      )

      const unexpectedRes = await POST({
        json: jest.fn().mockResolvedValue(cfBody)
      } as unknown as Request)
      expect(mockGenerateCloudflareVisual).toHaveBeenCalledWith(
        expect.objectContaining({
          accountId: secretAccount,
          apiToken: secretToken
        })
      )
      expect(unexpectedRes.status).toBe(500)
      const unexpectedJson = await unexpectedRes.json()
      expect(unexpectedJson.code).toBe("INTERNAL_ERROR")
      expect(unexpectedJson.requestId).toBeTruthy()
      expect(JSON.stringify(unexpectedJson)).not.toContain(secretAccount)
      expect(JSON.stringify(unexpectedJson)).not.toContain(secretToken)

      const logged = JSON.stringify(consoleErrorSpy.mock.calls)
      expect(logged).not.toContain(secretAccount)
      expect(logged).not.toContain(secretToken)
      expect(logged).not.toContain("https://cf.internal")
      consoleErrorSpy.mockRestore()
    })
  })
})
