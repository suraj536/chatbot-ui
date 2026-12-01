/**
 * @jest-environment node
 */

import { POST } from "@/app/api/adcraft/generate-copy/route"
import { AdCopyGenerationError } from "@/lib/server/adcraft/generate-ad-copy"
import * as ssrModule from "@supabase/ssr"

// Mock dependencies
jest.mock("@supabase/ssr")
jest.mock("next/headers", () => ({
  cookies: jest.fn(() => ({
    get: jest.fn()
  }))
}))

const mockGenerateAdvertisingCopy = jest.fn()
jest.mock("../../lib/server/adcraft/generate-ad-copy", () => {
  const actual = jest.requireActual("../../lib/server/adcraft/generate-ad-copy")
  return {
    ...actual,
    generateAdvertisingCopy: (...args: any[]) => mockGenerateAdvertisingCopy(...args)
  }
})

const mockGenerateCloudflareCopy = jest.fn()
jest.mock("../../lib/server/adcraft/generate-cloudflare-copy", () => {
  const actual = jest.requireActual(
    "../../lib/server/adcraft/generate-cloudflare-copy"
  )
  return {
    ...actual,
    generateCloudflareCopy: (...args: any[]) =>
      mockGenerateCloudflareCopy(...args)
  }
})

describe("POST /api/adcraft/generate-copy API Route", () => {
  const mockUser = { id: "user-123", email: "user@adcraft.ai" }
  const mockProfile = {
    user_id: "user-123",
    google_gemini_api_key: "test-gemini-key"
  }

  const validRequestBody = {
    productName: "EcoFlask Thermos",
    productDescription:
      "Vacuum-insulated stainless steel water bottle that keeps drinks cold for 24 hours.",
    price: "$29.99",
    offer: "Buy 1 Get 1 20% Off",
    platform: "instagram",
    tone: "casual",
    format: "square"
  }

  const mockGeneratedCopy = {
    headline: "Ice Cold for 24 Hours",
    primaryText:
      "Stay hydrated on every adventure with EcoFlask. Vacuum-insulated stainless steel keeps drinks freezing cold all day.",
    description: "Premium insulated 24-hour hydration flask.",
    callToAction: "Order EcoFlask Today",
    visualDirection:
      "Sleek metallic flask placed on a weathered granite boulder in a sunlit alpine landscape.",
    backgroundPrompt:
      "Commercial photography of sunlit alpine granite boulder, morning light, blurred evergreen forest in background, studio lighting, clean center space, no text, no words",
    suggestedLayout: {
      textPlacement: "top",
      productPlacement: "center",
      colorPaletteSuggestion: ["#0055A5", "#FFFFFF"]
    }
  }

  const geminiRequestBody = {
    ...validRequestBody,
    provider: "gemini" as const
  }

  const originalCfAccountId = process.env.CLOUDFLARE_ACCOUNT_ID
  const originalCfApiToken = process.env.CLOUDFLARE_API_TOKEN

  beforeEach(() => {
    jest.clearAllMocks()
    process.env.CLOUDFLARE_ACCOUNT_ID = "acct_cf_route_default_12345"
    process.env.CLOUDFLARE_API_TOKEN = "cf_route_default_token_12345"
  })

  afterEach(() => {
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

  it("returns 400 when request body contains invalid JSON", async () => {
    const invalidRequest = {
      json: jest.fn().mockRejectedValue(new Error("SyntaxError: Unexpected token"))
    } as unknown as Request

    const response = await POST(invalidRequest)
    expect(response.status).toBe(400)
    const json = await response.json()
    expect(json.code).toBe("INVALID_JSON")
  })

  it("returns 401 when request is unauthenticated (no Supabase user session)", async () => {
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
      json: jest.fn().mockResolvedValue(geminiRequestBody)
    } as unknown as Request

    const response = await POST(request)
    expect(response.status).toBe(404)
    const json = await response.json()
    expect(json.code).toBe("PROFILE_NOT_FOUND")
  })

  it("returns 400 when Google Gemini API key is not configured", async () => {
    const profileWithoutKey = { ...mockProfile, google_gemini_api_key: "" }
    const originalEnvKey = process.env.GOOGLE_GEMINI_API_KEY
    delete process.env.GOOGLE_GEMINI_API_KEY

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
      json: jest.fn().mockResolvedValue(geminiRequestBody)
    } as unknown as Request

    const response = await POST(request)
    expect(response.status).toBe(400)
    const json = await response.json()
    expect(json.code).toBe("MISSING_API_KEY")

    if (originalEnvKey) {
      process.env.GOOGLE_GEMINI_API_KEY = originalEnvKey
    }
  })

  it("returns 400 when input validation fails (missing required productName)", async () => {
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

    const invalidBody = { ...validRequestBody, productName: "" }
    const request = {
      json: jest.fn().mockResolvedValue(invalidBody)
    } as unknown as Request

    const response = await POST(request)
    expect(response.status).toBe(400)
    const json = await response.json()
    expect(json.code).toBe("VALIDATION_FAILED")
  })

  it("returns 403 when user is not authorized to access the provided workspaceId", async () => {
    const targetWorkspaceId = "11111111-2222-3333-4444-555555555555"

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
            // Workspace owned by a different user!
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

  it("returns 200 with structured ad copy response on successful Gemini backup execution and verifies minimized profile select", async () => {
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

    mockGenerateAdvertisingCopy.mockResolvedValue(mockGeneratedCopy)

    const request = {
      json: jest.fn().mockResolvedValue(geminiRequestBody)
    } as unknown as Request

    const response = await POST(request)
    expect(response.status).toBe(200)

    // Verify minimal profile query (only google_gemini_api_key requested)
    expect(mockSelect).toHaveBeenCalledWith("google_gemini_api_key")

    const json = await response.json()
    expect(json.success).toBe(true)
    expect(json.data.copy.headline).toBe(mockGeneratedCopy.headline)
    expect(json.data.copy.callToAction).toBe(mockGeneratedCopy.callToAction)
    expect(json.data.platform).toBe("instagram")
    expect(json.data.format.width).toBe(1080)
    expect(json.data.format.height).toBe(1080)
    expect(json.data.metadata.provider).toBe("gemini")
    expect(json.data.metadata.model).toBe("gemini-2.5-flash")
    expect(json.data.metadata.source).toBe("ai")
    expect(json.data.metadata.productName).toBe(validRequestBody.productName)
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
      model: "claude-3-opus"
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

  it("propagates sanitized AdCopyGenerationError status and message on upstream failure", async () => {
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

    mockGenerateAdvertisingCopy.mockRejectedValue(
      new AdCopyGenerationError(
        "Google Gemini rate limit reached or quota exhausted. Please check your account quota or try again later.",
        429,
        "RATE_LIMIT_EXCEEDED"
      )
    )

    const request = {
      json: jest.fn().mockResolvedValue(geminiRequestBody)
    } as unknown as Request

    const response = await POST(request)
    expect(response.status).toBe(429)
    const json = await response.json()
    expect(json.code).toBe("RATE_LIMIT_EXCEEDED")
    expect(json.message).toBe(
      "Google Gemini rate limit reached or quota exhausted. Please check your account quota or try again later."
    )
  })

  describe("Checkpoint 2 — Request Correlation ID & Safe Diagnostic Logging", () => {
    it("generates a unique request ID, propagates it to generateAdvertisingCopy, sets X-Request-Id header, and preserves response contracts", async () => {
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const sensitiveProfile = {
        user_id: "user-123",
        google_gemini_api_key: "AIzaSyRouteSecretKey99999"
      }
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
          single: jest
            .fn()
            .mockResolvedValue({ data: sensitiveProfile, error: null })
        })
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)
      mockGenerateAdvertisingCopy.mockResolvedValue(mockGeneratedCopy)

      try {
        const request = {
          json: jest.fn().mockResolvedValue(geminiRequestBody)
        } as unknown as Request

        const response = await POST(request)
        expect(response.status).toBe(200)

        const headerRequestId = response.headers.get("X-Request-Id")
        expect(headerRequestId).toBeTruthy()
        expect(mockGenerateAdvertisingCopy).toHaveBeenCalledWith(
          expect.objectContaining({
            modelId: "gemini-2.5-flash",
            requestId: headerRequestId
          })
        )

        const json = await response.json()
        expect(Object.keys(json).sort()).toEqual(["data", "success"])
        expect(json.data.metadata.model).toBe("gemini-2.5-flash")

        expect(infoSpy).toHaveBeenCalledWith(
          "AdCraft copy request started:",
          expect.objectContaining({
            requestId: headerRequestId,
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash"
          })
        )

        expect(infoSpy).toHaveBeenCalledWith(
          "AdCraft copy request completed:",
          expect.objectContaining({
            requestId: headerRequestId,
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            mappedStatus: 200,
            durationMs: expect.any(Number)
          })
        )

        const serializedLogs = JSON.stringify(infoSpy.mock.calls)
        expect(serializedLogs).not.toContain("AIzaSyRouteSecretKey99999")
        expect(serializedLogs).not.toContain(validRequestBody.productDescription)
        expect(serializedLogs).not.toContain(mockGeneratedCopy.headline)
      } finally {
        infoSpy.mockRestore()
      }
    })

    it("logs correlated diagnostic metadata on 502 AdCopyGenerationError without altering client error JSON or leaking secrets", async () => {
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const sensitiveProfile = {
        user_id: "user-123",
        google_gemini_api_key: "AIzaSyRouteSecretKey88888"
      }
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
          single: jest
            .fn()
            .mockResolvedValue({ data: sensitiveProfile, error: null })
        })
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)
      mockGenerateAdvertisingCopy.mockRejectedValue(
        new AdCopyGenerationError(
          "Google Gemini service is temporarily unavailable. Please try again shortly.",
          502,
          "UPSTREAM_API_ERROR"
        )
      )

      try {
        const request = {
          json: jest.fn().mockResolvedValue(geminiRequestBody)
        } as unknown as Request

        const response = await POST(request)
        expect(response.status).toBe(502)
        const requestId = response.headers.get("X-Request-Id")
        expect(requestId).toBeTruthy()

        const json = await response.json()
        expect(json).toEqual({
          message:
            "Google Gemini service is temporarily unavailable. Please try again shortly.",
          code: "UPSTREAM_API_ERROR"
        })

        expect(errorSpy).toHaveBeenCalledWith(
          "AdCopyGenerationError:",
          expect.objectContaining({
            requestId,
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            errorCategory: "UPSTREAM_API_ERROR",
            mappedStatus: 502,
            durationMs: expect.any(Number)
          })
        )

        const serializedLogs = JSON.stringify(errorSpy.mock.calls)
        expect(serializedLogs).not.toContain("AIzaSyRouteSecretKey88888")
        expect(serializedLogs).not.toContain(validRequestBody.productDescription)
      } finally {
        infoSpy.mockRestore()
        errorSpy.mockRestore()
      }
    })

    it("logs sanitized metadata on unexpected exceptions and preserves 500 INTERNAL_ERROR response contract", async () => {
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const sensitiveProfile = {
        user_id: "user-123",
        google_gemini_api_key: "AIzaSyRouteSecretKey77777"
      }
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
          single: jest
            .fn()
            .mockResolvedValue({ data: sensitiveProfile, error: null })
        })
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

      const unexpectedErr: any = new TypeError(
        "Request to https://generativelanguage.googleapis.com/v1beta?key=AIzaSyRouteSecretKey77777 failed"
      )
      unexpectedErr.cause = {
        code: "ECONNRESET",
        errno: -104,
        syscall: "read"
      }
      mockGenerateAdvertisingCopy.mockRejectedValue(unexpectedErr)

      try {
        const request = {
          json: jest.fn().mockResolvedValue(geminiRequestBody)
        } as unknown as Request

        const response = await POST(request)
        expect(response.status).toBe(500)
        const requestId = response.headers.get("X-Request-Id")
        expect(requestId).toBeTruthy()

        const json = await response.json()
        expect(json).toEqual({
          message:
            "An unexpected error occurred while generating advertising copy. Please try again.",
          code: "INTERNAL_ERROR"
        })

        expect(errorSpy).toHaveBeenCalledWith(
          "Unexpected advertisement copy generation error:",
          expect.objectContaining({
            requestId,
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            errorCategory: "INTERNAL_ERROR",
            mappedStatus: 500,
            causeCode: "ECONNRESET",
            causeErrno: -104,
            causeSyscall: "read"
          })
        )

        const serializedLogs = JSON.stringify(errorSpy.mock.calls)
        expect(serializedLogs).not.toContain("AIzaSyRouteSecretKey77777")
        expect(serializedLogs).not.toContain("generativelanguage.googleapis.com")
      } finally {
        infoSpy.mockRestore()
        errorSpy.mockRestore()
      }
    })

    it("propagates 504 TIMEOUT status, X-Request-Id header, and correlated timeout logs cleanly", async () => {
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const sensitiveProfile = {
        user_id: "user-123",
        google_gemini_api_key: "AIzaSyRouteSecretKey66666"
      }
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
          single: jest
            .fn()
            .mockResolvedValue({ data: sensitiveProfile, error: null })
        })
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)
      mockGenerateAdvertisingCopy.mockRejectedValue(
        new AdCopyGenerationError(
          "Gemini API request timed out after 45 seconds. Please try again.",
          504,
          "TIMEOUT"
        )
      )

      try {
        const request = {
          json: jest.fn().mockResolvedValue(geminiRequestBody)
        } as unknown as Request

        const response = await POST(request)
        expect(response.status).toBe(504)
        const requestId = response.headers.get("X-Request-Id")
        expect(requestId).toBeTruthy()

        const json = await response.json()
        expect(json).toEqual({
          message:
            "Gemini API request timed out after 45 seconds. Please try again.",
          code: "TIMEOUT"
        })

        expect(errorSpy).toHaveBeenCalledWith(
          "AdCopyGenerationError:",
          expect.objectContaining({
            requestId,
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            errorCategory: "TIMEOUT",
            mappedStatus: 504,
            durationMs: expect.any(Number)
          })
        )

        const serializedLogs = JSON.stringify(errorSpy.mock.calls)
        expect(serializedLogs).not.toContain("AIzaSyRouteSecretKey66666")
        expect(serializedLogs).not.toContain(validRequestBody.productDescription)
      } finally {
        infoSpy.mockRestore()
        errorSpy.mockRestore()
      }
    })

    it("uses valid ADCRAFT_GEMINI_MODEL server default and falls back cleanly on invalid configuration", async () => {
      const originalEnvModel = process.env.ADCRAFT_GEMINI_MODEL
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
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
      mockGenerateAdvertisingCopy.mockResolvedValue(mockGeneratedCopy)

      try {
        process.env.ADCRAFT_GEMINI_MODEL = "gemini-3.5-flash-lite"
        const resConfigured = await POST({
          json: jest.fn().mockResolvedValue(geminiRequestBody)
        } as unknown as Request)
        expect(resConfigured.status).toBe(200)
        const jsonConfigured = await resConfigured.json()
        expect(jsonConfigured.data.metadata.model).toBe("gemini-3.5-flash-lite")
        expect(mockGenerateAdvertisingCopy).toHaveBeenLastCalledWith(
          expect.objectContaining({
            modelId: "gemini-3.5-flash-lite"
          })
        )

        process.env.ADCRAFT_GEMINI_MODEL = "invalid-server-model"
        const resFallback = await POST({
          json: jest.fn().mockResolvedValue(geminiRequestBody)
        } as unknown as Request)
        expect(resFallback.status).toBe(200)
        const jsonFallback = await resFallback.json()
        expect(jsonFallback.data.metadata.model).toBe("gemini-2.5-flash")
        expect(mockGenerateAdvertisingCopy).toHaveBeenLastCalledWith(
          expect.objectContaining({
            modelId: "gemini-2.5-flash"
          })
        )
      } finally {
        infoSpy.mockRestore()
        if (originalEnvModel === undefined) {
          delete process.env.ADCRAFT_GEMINI_MODEL
        } else {
          process.env.ADCRAFT_GEMINI_MODEL = originalEnvModel
        }
      }
    })

    it("forwards explicit valid model selection and propagates 404 MODEL_NOT_AVAILABLE cleanly", async () => {
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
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

      mockGenerateAdvertisingCopy.mockRejectedValue(
        new AdCopyGenerationError(
          "Selected Gemini model 'gemini-2.5-flash' is unavailable or not enabled for your API project. Please select another supported Gemini model.",
          404,
          "MODEL_NOT_AVAILABLE"
        )
      )

      try {
        const request = {
          json: jest.fn().mockResolvedValue({
            ...validRequestBody,
            model: "gemini-2.5-flash"
          })
        } as unknown as Request

        const response = await POST(request)
        expect(response.status).toBe(404)
        const requestId = response.headers.get("X-Request-Id")
        expect(requestId).toBeTruthy()
        expect(mockGenerateAdvertisingCopy).toHaveBeenCalledWith(
          expect.objectContaining({
            modelId: "gemini-2.5-flash",
            requestId
          })
        )

        const json = await response.json()
        expect(json).toEqual({
          code: "MODEL_NOT_AVAILABLE",
          message:
            "Selected Gemini model 'gemini-2.5-flash' is unavailable or not enabled for your API project. Please select another supported Gemini model."
        })

        expect(errorSpy).toHaveBeenCalledWith(
          "AdCopyGenerationError:",
          expect.objectContaining({
            requestId,
            modelId: "gemini-2.5-flash",
            errorCategory: "MODEL_NOT_AVAILABLE",
            mappedStatus: 404
          })
        )
      } finally {
        infoSpy.mockRestore()
        errorSpy.mockRestore()
      }
    })

    it("propagates 502 UPSTREAM_SERVICE_UNAVAILABLE with X-Request-Id header and preserved modelId on 503 exhaustion", async () => {
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const sensitiveProfile = {
        user_id: "user-123",
        google_gemini_api_key: "AIzaSyRouteSecretKey503503"
      }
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
          single: jest
            .fn()
            .mockResolvedValue({ data: sensitiveProfile, error: null })
        })
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

      mockGenerateAdvertisingCopy.mockRejectedValue(
        new AdCopyGenerationError(
          "Google Gemini service is temporarily unavailable. Please try again shortly.",
          502,
          "UPSTREAM_SERVICE_UNAVAILABLE"
        )
      )

      try {
        const request = {
          json: jest.fn().mockResolvedValue({
            ...validRequestBody,
            model: "gemini-3.5-flash-lite"
          })
        } as unknown as Request

        const response = await POST(request)
        expect(response.status).toBe(502)
        const requestId = response.headers.get("X-Request-Id")
        expect(requestId).toBeTruthy()

        expect(mockGenerateAdvertisingCopy).toHaveBeenCalledWith(
          expect.objectContaining({
            modelId: "gemini-3.5-flash-lite",
            requestId
          })
        )

        const json = await response.json()
        expect(json).toEqual({
          code: "UPSTREAM_SERVICE_UNAVAILABLE",
          message:
            "Google Gemini service is temporarily unavailable. Please try again shortly."
        })

        expect(errorSpy).toHaveBeenCalledWith(
          "AdCopyGenerationError:",
          expect.objectContaining({
            requestId,
            provider: "Google Gemini",
            modelId: "gemini-3.5-flash-lite",
            errorCategory: "UPSTREAM_SERVICE_UNAVAILABLE",
            mappedStatus: 502,
            durationMs: expect.any(Number)
          })
        )

        const serializedLogs = JSON.stringify(errorSpy.mock.calls)
        expect(serializedLogs).not.toContain("AIzaSyRouteSecretKey503503")
        expect(serializedLogs).not.toContain(validRequestBody.productDescription)
      } finally {
        infoSpy.mockRestore()
        errorSpy.mockRestore()
      }
    })

    it("executes real generateAdvertisingCopy retry recovery through POST route without losing selected model or X-Request-Id", async () => {
      jest.useFakeTimers()
      const actualModule = jest.requireActual(
        "../../lib/server/adcraft/generate-ad-copy"
      )
      const originalFetch = global.fetch
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})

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

      const fetchSpy = jest
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 503,
          statusText: "Service Unavailable",
          text: async () =>
            JSON.stringify({
              error: {
                code: 503,
                status: "UNAVAILABLE",
                message: "Temporary demand spike"
              }
            })
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          headers: new Headers({ "Content-Type": "text/event-stream" }),
          body: (() => {
            const fullJson = JSON.stringify({
              ...mockGeneratedCopy,
              visualDirection:
                "Clean illuminated ceramic mug on matte slate stone with studio framing",
              backgroundPrompt:
                "Commercial product photography of slate stone table, soft directional rim lighting, negative space center, no text"
            })
            const mid = Math.floor(fullJson.length / 2)
            const sseChunks = [
              `data: ${JSON.stringify({
                candidates: [{ content: { parts: [{ thought: true, text: "thinking step" }] } }]
              })}\r\n\r\ndata: ${JSON.stringify({
                candidates: [{ content: { parts: [{ text: fullJson.slice(0, mid) }] } }]
              })}\r\n`,
              `\rdata: ${JSON.stringify({
                candidates: [{ content: { parts: [{ text: fullJson.slice(mid) }] }, finishReason: "STOP" }]
              })}\r\n\r\n`
            ]
            let idx = 0
            return {
              getReader: () => ({
                read: jest.fn(async () => {
                  if (idx >= sseChunks.length) {
                    return { done: true, value: undefined }
                  }
                  const value = Buffer.from(sseChunks[idx++], "utf-8")
                  return { done: false, value }
                }),
                cancel: jest.fn(async () => {}),
                releaseLock: jest.fn()
              })
            }
          })()
        })
      global.fetch = fetchSpy as any
      mockGenerateAdvertisingCopy.mockImplementationOnce(
        actualModule.generateAdvertisingCopy
      )

      try {
        const request = {
          json: jest.fn().mockResolvedValue({
            ...validRequestBody,
            model: "gemini-3.8-flash"
          })
        } as unknown as Request

        const responsePromise = POST(request)
        await jest.advanceTimersByTimeAsync(2000)
        const response = await responsePromise

        expect(response.status).toBe(200)
        expect(response.headers.get("X-Request-Id")).toBeTruthy()
        expect(fetchSpy).toHaveBeenCalledTimes(2)
        expect(fetchSpy.mock.calls[0][0]).toBe(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse"
        )
        expect(fetchSpy.mock.calls[1][0]).toBe(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse"
        )

        const json = await response.json()
        expect(json.success).toBe(true)
        expect(json.data.metadata.model).toBe("gemini-3.8-flash")
        expect(jest.getTimerCount()).toBe(0)
      } finally {
        jest.useRealTimers()
        global.fetch = originalFetch
        infoSpy.mockRestore()
        errorSpy.mockRestore()
      }
    })
  })

  describe("Checkpoint 4.0 — Cloudflare Primary Copy Route, Backup Gemini & Template Authorization", () => {
    it("defaults POST /api/adcraft/generate-copy to Cloudflare Workers AI without querying profiles and preserves workspace auth", async () => {
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const workspaceId = "11111111-2222-4333-8444-555555555555"
      const mockFrom = jest.fn((table: string) => {
        if (table === "workspaces") {
          return {
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            maybeSingle: jest.fn().mockResolvedValue({
              data: { id: workspaceId, user_id: mockUser.id },
              error: null
            })
          }
        }
        throw new Error(`Unexpected table lookup: ${table}`)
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
      mockGenerateCloudflareCopy.mockResolvedValue(mockGeneratedCopy)

      try {
        const request = {
          json: jest.fn().mockResolvedValue({
            ...validRequestBody,
            workspaceId
          })
        } as unknown as Request

        const response = await POST(request)
        expect(response.status).toBe(200)
        const requestId = response.headers.get("X-Request-Id")
        expect(requestId).toBeTruthy()

        expect(mockFrom).not.toHaveBeenCalledWith("profiles")
        expect(mockFrom).toHaveBeenCalledWith("workspaces")
        expect(mockGenerateCloudflareCopy).toHaveBeenCalledWith(
          expect.objectContaining({
            accountId: "acct_cf_route_default_12345",
            apiToken: "cf_route_default_token_12345",
            modelId: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
            requestId
          })
        )
        expect(mockGenerateAdvertisingCopy).not.toHaveBeenCalled()

        const json = await response.json()
        expect(json.success).toBe(true)
        expect(json.data.metadata.provider).toBe("cloudflare")
        expect(json.data.metadata.model).toBe(
          "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
        )
        expect(json.data.metadata.source).toBe("ai")

        const serializedLogs = JSON.stringify(infoSpy.mock.calls)
        expect(serializedLogs).not.toContain("cf_route_default_token_12345")
        expect(serializedLogs).not.toContain("acct_cf_route_default_12345")
      } finally {
        infoSpy.mockRestore()
      }
    })

    it("returns 400 MISSING_API_KEY without exposing env var names or failing over silently when Cloudflare credentials are missing", async () => {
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

      const response = await POST({
        json: jest.fn().mockResolvedValue(validRequestBody)
      } as unknown as Request)

      expect(response.status).toBe(400)
      expect(response.headers.get("X-Request-Id")).toBeTruthy()
      const json = await response.json()
      expect(json.code).toBe("MISSING_API_KEY")
      expect(json.message).toContain("Cloudflare Workers AI credentials")
      expect(json.message).not.toContain("CLOUDFLARE_ACCOUNT_ID")
      expect(json.message).not.toContain("CLOUDFLARE_API_TOKEN")
      expect(mockGenerateCloudflareCopy).not.toHaveBeenCalled()
      expect(mockGenerateAdvertisingCopy).not.toHaveBeenCalled()
    })

    it("rejects provider/model mismatch at validation and propagates template fallback cleanly with workspace authorization", async () => {
      const targetWorkspaceId = "11111111-2222-3333-4444-555555555555"
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      try {
        const mockSupabase = {
          auth: {
            getUser: jest.fn().mockResolvedValue({
              data: { user: mockUser },
              error: null
            })
          },
          from: jest.fn((table: string) => {
            if (table === "workspaces") {
              return {
                select: jest.fn().mockReturnThis(),
                eq: jest.fn().mockReturnThis(),
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { id: targetWorkspaceId, user_id: mockUser.id },
                  error: null
                })
              }
            }
            return {}
          })
        }
        ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

        const mismatchRes = await POST({
          json: jest.fn().mockResolvedValue({
            ...validRequestBody,
            provider: "cloudflare",
            model: "gemini-3.8-flash"
          })
        } as unknown as Request)
        expect(mismatchRes.status).toBe(400)
        expect((await mismatchRes.json()).code).toBe("VALIDATION_FAILED")

        const templateRes = await POST({
          json: jest.fn().mockResolvedValue({
            ...validRequestBody,
            provider: "template",
            workspaceId: targetWorkspaceId
          })
        } as unknown as Request)
        expect(templateRes.status).toBe(200)
        const templateJson = await templateRes.json()
        expect(templateJson.success).toBe(true)
        expect(templateJson.data.metadata.provider).toBe("template")
        expect(templateJson.data.metadata.model).toBe(
          "adcraft-deterministic-template-v1"
        )
        expect(templateJson.data.metadata.source).toBe("template")
        expect(templateJson.data.copy.headline).toContain("EcoFlask Thermos")
      } finally {
        infoSpy.mockRestore()
      }
    })

    it("propagates sanitized Cloudflare error diagnostics and X-Request-Id without leaking tokens, account IDs, or prompts", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      try {
        const mockSupabase = {
          auth: {
            getUser: jest.fn().mockResolvedValue({
              data: { user: mockUser },
              error: null
            })
          }
        }
        ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

        mockGenerateCloudflareCopy.mockRejectedValueOnce(
          new AdCopyGenerationError(
            "Cloudflare Workers AI is temporarily out of GPU capacity for this model. Please retry shortly or switch to Google Gemini backup.",
            503,
            "UPSTREAM_CAPACITY_UNAVAILABLE",
            {
              upstreamStatus: 429,
              providerErrorCode: 3040,
              providerReason:
                "Capacity exceeded for https://api.cloudflare.com acct_cf_route_default_12345 cf_route_default_token_12345",
              retryCount: 0
            }
          )
        )

        const response = await POST({
          json: jest.fn().mockResolvedValue(validRequestBody)
        } as unknown as Request)

        expect(response.status).toBe(503)
        const requestId = response.headers.get("X-Request-Id")
        expect(requestId).toBeTruthy()

        const json = await response.json()
        expect(json.code).toBe("UPSTREAM_CAPACITY_UNAVAILABLE")
        expect(json.diagnostics).toEqual({
          upstreamStatus: 429,
          providerErrorCode: 3040,
          providerReason: "Capacity exceeded for [REDACTED_URL] [REDACTED] [REDACTED]",
          retryCount: 0,
          modelId: "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
        })

        const serializedPayload = JSON.stringify(json)
        const serializedLogs = JSON.stringify(errorSpy.mock.calls)
        expect(serializedPayload).not.toContain("cf_route_default_token_12345")
        expect(serializedPayload).not.toContain("acct_cf_route_default_12345")
        expect(serializedPayload).not.toContain("https://")
        expect(serializedLogs).not.toContain("cf_route_default_token_12345")
        expect(serializedLogs).not.toContain("acct_cf_route_default_12345")
        expect(serializedLogs).not.toContain(validRequestBody.productDescription)
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("uses gemini-2.5-flash by default for Gemini backup POST requests while preserving explicit alternative models and Cloudflare primary default", async () => {
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      try {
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
        mockGenerateAdvertisingCopy.mockResolvedValue(mockGeneratedCopy)
        mockGenerateCloudflareCopy.mockResolvedValue(mockGeneratedCopy)

        const backupRes = await POST({
          json: jest.fn().mockResolvedValue({
            ...validRequestBody,
            provider: "gemini"
          })
        } as unknown as Request)
        expect(backupRes.status).toBe(200)
        expect((await backupRes.json()).data.metadata.model).toBe("gemini-2.5-flash")
        expect(mockGenerateAdvertisingCopy).toHaveBeenLastCalledWith(
          expect.objectContaining({ modelId: "gemini-2.5-flash" })
        )

        const explicitAltRes = await POST({
          json: jest.fn().mockResolvedValue({
            ...validRequestBody,
            provider: "gemini",
            model: "gemini-2.5-pro"
          })
        } as unknown as Request)
        expect(explicitAltRes.status).toBe(200)
        expect((await explicitAltRes.json()).data.metadata.model).toBe("gemini-2.5-pro")
        expect(mockGenerateAdvertisingCopy).toHaveBeenLastCalledWith(
          expect.objectContaining({ modelId: "gemini-2.5-pro" })
        )

        const primaryRes = await POST({
          json: jest.fn().mockResolvedValue(validRequestBody)
        } as unknown as Request)
        expect(primaryRes.status).toBe(200)
        expect((await primaryRes.json()).data.metadata.provider).toBe("cloudflare")
        expect(mockGenerateCloudflareCopy).toHaveBeenLastCalledWith(
          expect.objectContaining({
            modelId: "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
          })
        )
      } finally {
        infoSpy.mockRestore()
      }
    })
  })

  describe("Checkpoint G2 — Gemini Timeout Diagnostics Propagation through POST Route", () => {
    it("forwards safe Gemini fetch-timeout diagnostics and X-Request-Id cleanly without leaking secrets or URLs", async () => {
      jest.useFakeTimers()
      const actualModule = jest.requireActual(
        "../../lib/server/adcraft/generate-ad-copy"
      )
      const originalFetch = global.fetch
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})

      const sensitiveProfile = {
        user_id: "user-123",
        google_gemini_api_key: "AIzaSyRouteG2SecretKey_Fetch"
      }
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
          single: jest
            .fn()
            .mockResolvedValue({ data: sensitiveProfile, error: null })
        })
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

      global.fetch = jest.fn().mockImplementation(
        (_url: string, init: any) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener(
              "abort",
              () =>
                reject(
                  Object.assign(new Error("The operation was aborted"), {
                    name: "AbortError"
                  })
                ),
              { once: true }
            )
          })
      ) as any

      mockGenerateAdvertisingCopy.mockImplementationOnce(
        actualModule.generateAdvertisingCopy
      )

      try {
        const request = {
          json: jest.fn().mockResolvedValue({
            ...validRequestBody,
            provider: "gemini"
          })
        } as unknown as Request

        const responsePromise = POST(request)
        await jest.advanceTimersByTimeAsync(45000)
        const response = await responsePromise

        expect(response.status).toBe(504)
        const requestId = response.headers.get("X-Request-Id")
        expect(requestId).toBeTruthy()

        const json = await response.json()
        expect(json).toEqual({
          code: "TIMEOUT",
          message: "Gemini API request timed out after 45 seconds. Please try again.",
          diagnostics: {
            modelId: "gemini-2.5-flash",
            timeoutMs: 45000,
            failurePhase: "fetch",
            attempt: 1,
            retryCount: 0,
            providerReason: "Timed out waiting for Gemini API response headers"
          }
        })

        expect(errorSpy).toHaveBeenCalledWith(
          "AdCopyGenerationError:",
          expect.objectContaining({
            requestId,
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            errorCategory: "TIMEOUT",
            mappedStatus: 504,
            failurePhase: "fetch",
            timeoutMs: 45000,
            attempt: 1
          })
        )

        const serialized = JSON.stringify({ json, logs: errorSpy.mock.calls })
        expect(serialized).not.toContain("AIzaSyRouteG2SecretKey_Fetch")
        expect(serialized).not.toContain(validRequestBody.productDescription)
      } finally {
        global.fetch = originalFetch
        infoSpy.mockRestore()
        errorSpy.mockRestore()
      }
    })

    it("forwards safe Gemini response_stream timeout and upstream HTTP diagnostics with headersDurationMs/streamDurationMs", async () => {
      jest.useFakeTimers()
      const actualModule = jest.requireActual(
        "../../lib/server/adcraft/generate-ad-copy"
      )
      const originalFetch = global.fetch
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})

      const sensitiveProfile = {
        user_id: "user-123",
        google_gemini_api_key: "AIzaSyRouteG2SecretKey_Stream"
      }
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
          single: jest
            .fn()
            .mockResolvedValue({ data: sensitiveProfile, error: null })
        })
      }
      ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(mockSupabase)

      const cancel = jest.fn(async () => {})
      const releaseLock = jest.fn()
      const encoder = new TextEncoder()
      let readOnce = false

      global.fetch = jest.fn().mockImplementation(
        () =>
          new Promise(resolve => {
            setTimeout(() => {
              resolve({
                ok: true,
                status: 200,
                headers: new Headers({ "content-type": "text/event-stream" }),
                body: {
                  getReader: () => ({
                    read: jest.fn(async () => {
                      if (!readOnce) {
                        readOnce = true
                        return {
                          done: false,
                          value: encoder.encode(
                            `data: ${JSON.stringify({
                              candidates: [
                                {
                                  content: {
                                    parts: [{ thought: true, text: "thinking" }]
                                  }
                                }
                              ]
                            })}\n\n`
                          )
                        }
                      }
                      return await new Promise<any>(() => {})
                    }),
                    cancel,
                    releaseLock
                  })
                }
              })
            }, 250)
          })
      ) as any

      mockGenerateAdvertisingCopy.mockImplementationOnce(
        actualModule.generateAdvertisingCopy
      )

      try {
        const request = {
          json: jest.fn().mockResolvedValue({
            ...validRequestBody,
            provider: "gemini",
            model: "gemini-2.5-flash"
          })
        } as unknown as Request

        const responsePromise = POST(request)
        await jest.advanceTimersByTimeAsync(45000)
        const response = await responsePromise

        expect(response.status).toBe(504)
        const json = await response.json()
        expect(json.diagnostics).toEqual({
          modelId: "gemini-2.5-flash",
          timeoutMs: 45000,
          failurePhase: "response_stream",
          attempt: 1,
          retryCount: 0,
          headersDurationMs: 250,
          streamDurationMs: 44750,
          upstreamStatus: 200,
          providerReason: "Timed out while streaming Gemini response"
        })

        // Also verify sanitized HTTP 429 diagnostics through route
        global.fetch = jest.fn().mockResolvedValueOnce({
          ok: false,
          status: 429,
          statusText: "Too Many Requests",
          text: async () =>
            JSON.stringify({
              error: {
                status: "RESOURCE_EXHAUSTED",
                message:
                  "Rate limit hit on https://generativelanguage.googleapis.com?key=AIzaSyRouteG2SecretKey_Stream"
              }
            })
        }) as any
        mockGenerateAdvertisingCopy.mockImplementationOnce(
          actualModule.generateAdvertisingCopy
        )

        const rateRes = await POST({
          json: jest.fn().mockResolvedValue({
            ...validRequestBody,
            provider: "gemini"
          })
        } as unknown as Request)
        expect(rateRes.status).toBe(429)
        const rateJson = await rateRes.json()
        expect(rateJson.diagnostics).toMatchObject({
          modelId: "gemini-2.5-flash",
          timeoutMs: 45000,
          failurePhase: "response_headers",
          attempt: 1,
          retryCount: 0,
          upstreamStatus: 429,
          providerErrorCode: "RESOURCE_EXHAUSTED"
        })
        expect(rateJson.diagnostics.providerReason).not.toContain(
          "AIzaSyRouteG2SecretKey_Stream"
        )
        expect(rateJson.diagnostics.providerReason).not.toContain(
          "generativelanguage.googleapis.com"
        )
      } finally {
        global.fetch = originalFetch
        infoSpy.mockRestore()
        errorSpy.mockRestore()
      }
    })
  })

  describe("Checkpoint G4 — Gemini Key Normalization, Fallback & Profile Error Handling", () => {
    it("falls back to trimmed env key when profile key is whitespace-only and preserves trimmed personal key precedence", async () => {
      const originalEnvKey = process.env.GOOGLE_GEMINI_API_KEY
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      try {
        process.env.GOOGLE_GEMINI_API_KEY = "  mock-env-gemini-key-trimmed  "
        const mockSupabaseWhitespace = {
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
              data: { google_gemini_api_key: "   \n\t " },
              error: null
            })
          })
        }
        ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(
          mockSupabaseWhitespace
        )
        mockGenerateAdvertisingCopy.mockResolvedValue(mockGeneratedCopy)

        const fallbackRes = await POST({
          json: jest.fn().mockResolvedValue(geminiRequestBody)
        } as unknown as Request)
        expect(fallbackRes.status).toBe(200)
        expect(mockGenerateAdvertisingCopy).toHaveBeenLastCalledWith(
          expect.objectContaining({
            apiKey: "mock-env-gemini-key-trimmed"
          })
        )

        const mockSupabasePersonal = {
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
              data: { google_gemini_api_key: "  mock-profile-key-xyz  " },
              error: null
            })
          })
        }
        ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(
          mockSupabasePersonal
        )

        const personalRes = await POST({
          json: jest.fn().mockResolvedValue(geminiRequestBody)
        } as unknown as Request)
        expect(personalRes.status).toBe(200)
        expect(mockGenerateAdvertisingCopy).toHaveBeenLastCalledWith(
          expect.objectContaining({
            apiKey: "mock-profile-key-xyz"
          })
        )
      } finally {
        infoSpy.mockRestore()
        if (originalEnvKey === undefined) {
          delete process.env.GOOGLE_GEMINI_API_KEY
        } else {
          process.env.GOOGLE_GEMINI_API_KEY = originalEnvKey
        }
      }
    })

    it("distinguishes Supabase profile query failures from missing profiles and honors workspace auth on env fallback", async () => {
      const originalEnvKey = process.env.GOOGLE_GEMINI_API_KEY
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      try {
        // 1. Real DB query failure with no env key -> 503 PROFILE_LOOKUP_FAILED (not 404 PROFILE_NOT_FOUND)
        delete process.env.GOOGLE_GEMINI_API_KEY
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
              error: { code: "08006", message: "Connection reset by DB" }
            })
          })
        }
        ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(dbErrSupabase)

        const dbErrRes = await POST({
          json: jest.fn().mockResolvedValue(geminiRequestBody)
        } as unknown as Request)
        expect(dbErrRes.status).toBe(503)
        expect((await dbErrRes.json()).code).toBe("PROFILE_LOOKUP_FAILED")

        // 2. Real DB query failure WITH env key still succeeds cleanly AND enforces workspace ownership
        process.env.GOOGLE_GEMINI_API_KEY = "mock-env-fallback-key"
        const workspaceId = "11111111-1111-4111-8111-111111111111"
        const dbErrForbiddenWorkspaceSupabase = {
          auth: {
            getUser: jest.fn().mockResolvedValue({
              data: { user: mockUser },
              error: null
            })
          },
          from: jest.fn().mockImplementation((table: string) => {
            if (table === "profiles") {
              return {
                select: jest.fn().mockReturnThis(),
                eq: jest.fn().mockReturnThis(),
                single: jest.fn().mockResolvedValue({
                  data: null,
                  error: { code: "08006", message: "Temporary DB outage" }
                })
              }
            }
            return {
              select: jest.fn().mockReturnThis(),
              eq: jest.fn().mockReturnThis(),
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: workspaceId, user_id: "other-user" },
                error: null
              })
            }
          })
        }
        ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(
          dbErrForbiddenWorkspaceSupabase
        )

        const forbiddenRes = await POST({
          json: jest.fn().mockResolvedValue({
            ...geminiRequestBody,
            workspaceId
          })
        } as unknown as Request)
        expect(forbiddenRes.status).toBe(403)
        expect((await forbiddenRes.json()).code).toBe("FORBIDDEN_WORKSPACE")

        mockGenerateAdvertisingCopy.mockResolvedValueOnce(mockGeneratedCopy)
        const allowedRes = await POST({
          json: jest.fn().mockResolvedValue(geminiRequestBody)
        } as unknown as Request)
        expect(allowedRes.status).toBe(200)
        expect(mockGenerateAdvertisingCopy).toHaveBeenLastCalledWith(
          expect.objectContaining({ apiKey: "mock-env-fallback-key" })
        )

        // 3. Genuine PGRST116 missing profile row still returns 404 PROFILE_NOT_FOUND
        const pgrst116Supabase = {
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
              error: { code: "PGRST116", message: "0 rows returned" }
            })
          })
        }
        ;(ssrModule.createServerClient as jest.Mock).mockReturnValue(
          pgrst116Supabase
        )

        const missingRes = await POST({
          json: jest.fn().mockResolvedValue(geminiRequestBody)
        } as unknown as Request)
        expect(missingRes.status).toBe(404)
        expect((await missingRes.json()).code).toBe("PROFILE_NOT_FOUND")
      } finally {
        infoSpy.mockRestore()
        errorSpy.mockRestore()
        if (originalEnvKey === undefined) {
          delete process.env.GOOGLE_GEMINI_API_KEY
        } else {
          process.env.GOOGLE_GEMINI_API_KEY = originalEnvKey
        }
      }
    })

    it("forwards sanitized finishReason diagnostics through POST route error responses", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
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

      mockGenerateAdvertisingCopy.mockRejectedValueOnce(
        new AdCopyGenerationError(
          "Gemini returned an invalid or unparseable response. Please try again.",
          502,
          "MALFORMED_AI_RESPONSE",
          {
            modelId: "gemini-2.5-flash",
            timeoutMs: 45000,
            failurePhase: "response_parsing",
            attempt: 1,
            retryCount: 0,
            finishReason: "MAX_TOKENS",
            providerReason:
              "Gemini candidate text was not valid JSON (finish reason: MAX_TOKENS)"
          }
        )
      )

      try {
        const response = await POST({
          json: jest.fn().mockResolvedValue(geminiRequestBody)
        } as unknown as Request)
        expect(response.status).toBe(502)
        const json = await response.json()
        expect(json.diagnostics).toMatchObject({
          failurePhase: "response_parsing",
          finishReason: "MAX_TOKENS"
        })
      } finally {
        errorSpy.mockRestore()
      }
    })
  })
})
