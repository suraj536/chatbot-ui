/**
 * @jest-environment node
 */

import {
  generateCloudflareCopy,
  buildCloudflareCopyRequestBody,
  CLOUDFLARE_AD_COPY_JSON_SCHEMA,
  CLOUDFLARE_COPY_MAX_TOKENS,
  DEFAULT_CLOUDFLARE_COPY_TIMEOUT_MS,
  resolveCloudflareCopyEndpoint
} from "@/lib/server/adcraft/generate-cloudflare-copy"
import { generateDeterministicTemplateCopy } from "@/lib/server/adcraft/generate-template-copy"
import { generateStudioAdCopy } from "@/lib/server/adcraft/generate-studio-copy"
import {
  AdGenerationRequest,
  AdGenerationRequestSchema,
  DEFAULT_CLOUDFLARE_COPY_MODEL,
  DEFAULT_COPY_PROVIDER,
  DEFAULT_GEMINI_MODEL,
  GeneratedAdCopySchema,
  getCopyProviderForModel,
  resolveDefaultCloudflareCopyModel,
  resolveDefaultCopyModel,
  resolveDefaultCopyProvider,
  SUPPORTED_CLOUDFLARE_COPY_MODELS,
  SUPPORTED_COPY_PROVIDERS,
  TEMPLATE_COPY_MODEL
} from "@/types/adcraft"

describe("Checkpoint 4.0 — Cloudflare Primary Copy Provider, Multi-Provider Service & Template Fallback", () => {
  const validRequest: AdGenerationRequest = {
    productName: "AeroGlide Runner X",
    productDescription:
      "Ultra-lightweight high-performance road running shoes featuring carbon fiber bounce plates.",
    targetAudience: "Marathon runners aged 20-45",
    productFeatures: [
      "Carbon-fiber propulsion plate",
      "Breathable engineered mesh upper"
    ],
    price: "$149.99",
    offer: "Free Shipping",
    campaignObjective: "conversions",
    platform: "instagram",
    tone: "inspirational",
    callToAction: "Shop AeroGlide Now",
    brandName: "AeroSport Gear",
    brandColors: ["#FF4500", "#1A1A1A"],
    format: "square"
  }

  const validCopyOutput = {
    headline: "Unleash Your True Stride",
    primaryText:
      "Built with responsive carbon-fiber propulsion, AeroGlide Runner X turns every mile into forward momentum.",
    description: "Ultra-lightweight carbon fiber road running shoe.",
    callToAction: "Shop AeroGlide Now",
    visualDirection:
      "Dynamic low-angle framing of the running shoe centered above a clean sunlit track surface.",
    backgroundPrompt:
      "Minimalist running track at sunrise with warm golden rim light and smooth open center surface, no text, no words",
    suggestedLayout: {
      textPlacement: "top" as const,
      productPlacement: "center" as const,
      colorPaletteSuggestion: ["#FF4500", "#1A1A1A", "#FFFFFF"]
    },
    headlineAlternatives: [
      "Engineered for Road Speed",
      "Carbon Propulsion, Effortless Stride"
    ],
    copyAlternatives: [
      "Run farther with AeroGlide Runner X — lightweight engineered mesh and Free Shipping."
    ]
  }

  const cfAccountId = "acct_cf_copy_12345678"
  const cfToken = "cf_secret_token_copy_987654"
  const geminiKey = "AIzaSyMockedBackupGeminiKey_123"

  afterEach(() => {
    jest.useRealTimers()
    delete process.env.ADCRAFT_COPY_PROVIDER
    delete process.env.ADCRAFT_CLOUDFLARE_COPY_MODEL
    delete process.env.ADCRAFT_CLOUDFLARE_COPY_TIMEOUT_MS
  })

  // ==========================================================================
  // 1. PROVIDER REGISTRY & CONTRACT DEFAULTS
  // ==========================================================================
  describe("Provider Registry & Contract Defaults", () => {
    it("configures Cloudflare as DEFAULT_COPY_PROVIDER with Llama 3.3 70B FP8 Fast default model", () => {
      expect(DEFAULT_COPY_PROVIDER).toBe("cloudflare")
      expect(SUPPORTED_COPY_PROVIDERS).toEqual([
        "cloudflare",
        "gemini",
        "template"
      ])
      expect(DEFAULT_CLOUDFLARE_COPY_MODEL).toBe(
        "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
      )
      expect(SUPPORTED_CLOUDFLARE_COPY_MODELS).toEqual([
        "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        "@cf/meta/llama-3.1-8b-instruct-fp8"
      ])
      expect(resolveDefaultCopyProvider()).toBe("cloudflare")
      expect(resolveDefaultCopyModel()).toBe(
        "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
      )
      expect(resolveDefaultCopyModel("gemini")).toBe(DEFAULT_GEMINI_MODEL)
      expect(resolveDefaultCopyModel("template")).toBe(TEMPLATE_COPY_MODEL)
    })

    it("resolves env overrides safely and infers provider from model ID", () => {
      process.env.ADCRAFT_COPY_PROVIDER = "gemini"
      expect(resolveDefaultCopyProvider()).toBe("gemini")

      process.env.ADCRAFT_COPY_PROVIDER = "unknown-provider"
      expect(resolveDefaultCopyProvider()).toBe("cloudflare")

      process.env.ADCRAFT_CLOUDFLARE_COPY_MODEL =
        "@cf/meta/llama-3.1-8b-instruct-fp8"
      expect(resolveDefaultCloudflareCopyModel()).toBe(
        "@cf/meta/llama-3.1-8b-instruct-fp8"
      )

      process.env.ADCRAFT_CLOUDFLARE_COPY_MODEL = "invalid-model"
      expect(resolveDefaultCloudflareCopyModel()).toBe(
        "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
      )

      expect(
        getCopyProviderForModel("@cf/meta/llama-3.3-70b-instruct-fp8-fast")
      ).toBe("cloudflare")
      expect(getCopyProviderForModel("gemini-3.8-flash")).toBe("gemini")
      expect(getCopyProviderForModel(TEMPLATE_COPY_MODEL)).toBe("template")
    })

    it("validates provider/model combinations and rejects mismatches in AdGenerationRequestSchema", () => {
      expect(
        AdGenerationRequestSchema.safeParse({
          ...validRequest,
          provider: "cloudflare",
          model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
        }).success
      ).toBe(true)

      expect(
        AdGenerationRequestSchema.safeParse({
          ...validRequest,
          model: "gemini-3.8-flash"
        }).success
      ).toBe(true)

      const mismatchCfGemini = AdGenerationRequestSchema.safeParse({
        ...validRequest,
        provider: "cloudflare",
        model: "gemini-3.8-flash"
      })
      expect(mismatchCfGemini.success).toBe(false)

      const mismatchGeminiCf = AdGenerationRequestSchema.safeParse({
        ...validRequest,
        provider: "gemini",
        model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
      })
      expect(mismatchGeminiCf.success).toBe(false)

      const retiredGemini = AdGenerationRequestSchema.safeParse({
        ...validRequest,
        provider: "gemini",
        model: "gemini-2.0-flash"
      })
      expect(retiredGemini.success).toBe(false)
    })
  })

  // ==========================================================================
  // 2. CLOUDFLARE WORKERS AI COPY ADAPTER
  // ==========================================================================
  describe("generateCloudflareCopy Adapter", () => {
    it("constructs Workers AI REST endpoint and validates account/token/model inputs", () => {
      expect(
        resolveCloudflareCopyEndpoint(
          cfAccountId,
          "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
        )
      ).toBe(
        `https://api.cloudflare.com/client/v4/accounts/${cfAccountId}/ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast`
      )

      expect(() =>
        resolveCloudflareCopyEndpoint(
          "bad!",
          "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
        )
      ).toThrow(/account configuration is invalid/i)

      expect(() =>
        resolveCloudflareCopyEndpoint(cfAccountId, "nonexistent-model" as any)
      ).toThrow(/Unsupported Cloudflare copy model/i)
    })

    it("rejects missing credentials or unsupported models before calling fetch", async () => {
      const mockFetch = jest.fn()

      await expect(
        generateCloudflareCopy({
          request: validRequest,
          accountId: "",
          apiToken: cfToken,
          fetchFn: mockFetch as any
        })
      ).rejects.toMatchObject({ status: 400, code: "MISSING_API_KEY" })

      await expect(
        generateCloudflareCopy({
          request: validRequest,
          accountId: cfAccountId,
          apiToken: cfToken,
          modelId: "gemini-3.8-flash",
          fetchFn: mockFetch as any
        })
      ).rejects.toMatchObject({ status: 400, code: "INVALID_MODEL" })

      expect(mockFetch).not.toHaveBeenCalled()
    })

    it("builds Workers AI JSON Mode request preserving structured Step 1 fields and parses object result.response", async () => {
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            success: true,
            errors: [],
            result: {
              response: validCopyOutput,
              usage: { prompt_tokens: 210, completion_tokens: 180 }
            }
          })
      })

      try {
        const result = await generateCloudflareCopy({
          request: validRequest,
          accountId: cfAccountId,
          apiToken: cfToken,
          requestId: "req-cf-object-ok",
          fetchFn: mockFetch as any
        })

        expect(result).toEqual(validCopyOutput)
        expect(mockFetch).toHaveBeenCalledTimes(1)
        const [url, init] = mockFetch.mock.calls[0]
        expect(url).toBe(
          `https://api.cloudflare.com/client/v4/accounts/${cfAccountId}/ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast`
        )
        expect(init.method).toBe("POST")
        expect(init.headers).toEqual({
          Authorization: `Bearer ${cfToken}`,
          "Content-Type": "application/json"
        })

        const body = JSON.parse(init.body)
        expect(body).toEqual(buildCloudflareCopyRequestBody(validRequest))
        expect(body.max_tokens).toBe(CLOUDFLARE_COPY_MAX_TOKENS)
        expect(body.response_format).toEqual({
          type: "json_schema",
          json_schema: CLOUDFLARE_AD_COPY_JSON_SCHEMA
        })
        expect(body.messages[1].content).toContain("AeroGlide Runner X")
        expect(body.messages[1].content).toContain("$149.99")
        expect(body.messages[1].content).toContain("Free Shipping")
        expect(body.messages[1].content).toContain("INSTAGRAM")
        expect(body.messages[1].content).toContain("INSPIRATIONAL")

        const serializedLogs = JSON.stringify(infoSpy.mock.calls)
        expect(serializedLogs).not.toContain(cfToken)
        expect(serializedLogs).not.toContain(cfAccountId)
        expect(serializedLogs).not.toContain(validRequest.productDescription)
        expect(serializedLogs).not.toContain(validCopyOutput.headline)
        expect(serializedLogs).toContain("req-cf-object-ok")
      } finally {
        infoSpy.mockRestore()
      }
    })

    it("handles serialized JSON string result.response and OpenAI-compatible choices payload", async () => {
      const stringFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            success: true,
            errors: [],
            result: {
              response: "```json\n" + JSON.stringify(validCopyOutput) + "\n```"
            }
          })
      })

      const resString = await generateCloudflareCopy({
        request: validRequest,
        accountId: cfAccountId,
        apiToken: cfToken,
        modelId: "@cf/meta/llama-3.1-8b-instruct-fp8",
        fetchFn: stringFetch as any
      })
      expect(resString.headline).toBe(validCopyOutput.headline)
      expect(stringFetch.mock.calls[0][0]).toContain(
        "@cf/meta/llama-3.1-8b-instruct-fp8"
      )

      const choicesFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            choices: [
              { message: { content: JSON.stringify(validCopyOutput) } }
            ]
          })
      })

      const resChoices = await generateCloudflareCopy({
        request: validRequest,
        accountId: cfAccountId,
        apiToken: cfToken,
        fetchFn: choicesFetch as any
      })
      expect(resChoices.callToAction).toBe(validCopyOutput.callToAction)
    })

    it("rejects malformed responses, schema violations, empty candidates, and JSON Mode errors", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      try {
        await expect(
          generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: jest.fn().mockResolvedValue({
              ok: true,
              status: 200,
              text: async () => "<html>Bad Gateway</html>"
            }) as any
          })
        ).rejects.toMatchObject({ status: 502, code: "MALFORMED_AI_RESPONSE" })

        await expect(
          generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: jest.fn().mockResolvedValue({
              ok: true,
              status: 200,
              text: async () =>
                JSON.stringify({
                  success: true,
                  errors: [],
                  result: { response: "" }
                })
            }) as any
          })
        ).rejects.toMatchObject({ status: 502, code: "EMPTY_CANDIDATE" })

        await expect(
          generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: jest.fn().mockResolvedValue({
              ok: true,
              status: 200,
              text: async () =>
                JSON.stringify({
                  success: true,
                  errors: [],
                  result: { response: { headline: "Hi" } }
                })
            }) as any
          })
        ).rejects.toMatchObject({ status: 502, code: "SCHEMA_VALIDATION_ERROR" })

        await expect(
          generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: jest.fn().mockResolvedValue({
              ok: true,
              status: 200,
              text: async () =>
                JSON.stringify({
                  success: false,
                  errors: [{ code: 5000, message: "JSON Mode couldn't be met" }]
                })
            }) as any
          })
        ).rejects.toMatchObject({ status: 502, code: "GENERATION_REJECTED" })
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("classifies Cloudflare HTTP 429/401/404 errors safely without retrying non-transient statuses", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      try {
        const fetch429 = jest.fn().mockResolvedValue({
          ok: false,
          status: 429,
          statusText: "Too Many Requests",
          text: async () =>
            JSON.stringify({
              success: false,
              errors: [
                {
                  code: 4006,
                  message: `Free Neuron daily quota reached for ${cfToken}`
                }
              ]
            })
        })
        await expect(
          generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            requestId: "req-cf-429",
            fetchFn: fetch429 as any
          })
        ).rejects.toMatchObject({
          status: 429,
          code: "DAILY_NEURON_QUOTA_EXHAUSTED",
          diagnostics: {
            upstreamStatus: 429,
            providerErrorCode: 4006,
            retryCount: 0
          }
        })
        expect(fetch429).toHaveBeenCalledTimes(1)

        const fetch401 = jest.fn().mockResolvedValue({
          ok: false,
          status: 401,
          statusText: "Unauthorized",
          text: async () =>
            JSON.stringify({ errors: [{ code: 10000, message: "Bad auth" }] })
        })
        await expect(
          generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: fetch401 as any
          })
        ).rejects.toMatchObject({
          status: 400,
          code: "INVALID_API_KEY_OR_REQUEST"
        })

        const fetch404 = jest.fn().mockResolvedValue({
          ok: false,
          status: 404,
          statusText: "Not Found",
          text: async () => JSON.stringify({ errors: [{ message: "Not found" }] })
        })
        await expect(
          generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: fetch404 as any
          })
        ).rejects.toMatchObject({ status: 404, code: "MODEL_NOT_AVAILABLE" })

        const serializedLogs = JSON.stringify(errorSpy.mock.calls)
        expect(serializedLogs).not.toContain(cfToken)
        expect(serializedLogs).not.toContain(cfAccountId)
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("retries transient 503 once within deadline and preserves selected model", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})

      const mockFetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 503,
          statusText: "Service Unavailable",
          text: async () => JSON.stringify({ errors: [{ message: "Busy" }] })
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              success: true,
              errors: [],
              result: { response: validCopyOutput }
            })
        })

      try {
        const promise = generateCloudflareCopy({
          request: validRequest,
          accountId: cfAccountId,
          apiToken: cfToken,
          modelId: "@cf/meta/llama-3.1-8b-instruct-fp8",
          requestId: "req-cf-503-recover",
          fetchFn: mockFetch as any
        })

        await jest.advanceTimersByTimeAsync(1500)
        const result = await promise

        expect(result.headline).toBe(validCopyOutput.headline)
        expect(mockFetch).toHaveBeenCalledTimes(2)
        expect(mockFetch.mock.calls[0][0]).toContain(
          "@cf/meta/llama-3.1-8b-instruct-fp8"
        )
        expect(mockFetch.mock.calls[1][0]).toContain(
          "@cf/meta/llama-3.1-8b-instruct-fp8"
        )
        expect(jest.getTimerCount()).toBe(0)
      } finally {
        errorSpy.mockRestore()
        infoSpy.mockRestore()
      }
    })

    it("enforces bounded timeout via AbortController and cleans up timers", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      let capturedSignal: AbortSignal | undefined
      const hangingFetch = jest.fn().mockImplementation((_u: string, init: any) => {
        capturedSignal = init?.signal
        return new Promise((_resolve, reject) => {
          capturedSignal?.addEventListener("abort", () => {
            const err = new Error("Aborted")
            err.name = "AbortError"
            reject(err)
          })
        })
      })

      try {
        const promise = generateCloudflareCopy({
          request: validRequest,
          accountId: cfAccountId,
          apiToken: cfToken,
          timeoutMs: DEFAULT_CLOUDFLARE_COPY_TIMEOUT_MS,
          fetchFn: hangingFetch as any
        })

        const rejection = expect(promise).rejects.toMatchObject({
          status: 504,
          code: "TIMEOUT"
        })

        await jest.advanceTimersByTimeAsync(DEFAULT_CLOUDFLARE_COPY_TIMEOUT_MS)
        await rejection
        expect(capturedSignal?.aborted).toBe(true)
        expect(jest.getTimerCount()).toBe(0)
      } finally {
        errorSpy.mockRestore()
      }
    })
  })

  // ==========================================================================
  // 3. DETERMINISTIC TEMPLATE FALLBACK & PROVIDER-INDEPENDENT ORCHESTRATOR
  // ==========================================================================
  describe("Deterministic Template Copy & generateStudioAdCopy Orchestrator", () => {
    it("generates validated template copy strictly from Step 1 inputs without inventing unprovided prices or offers", () => {
      const minimalInput: AdGenerationRequest = {
        productName: "PureCeramic Mug",
        productDescription: "Hand-finished matte stoneware coffee cup.",
        platform: "linkedin",
        tone: "professional",
        format: "landscape"
      }

      const copy = generateDeterministicTemplateCopy(minimalInput)
      expect(GeneratedAdCopySchema.safeParse(copy).success).toBe(true)
      expect(copy.headline).toContain("PureCeramic Mug")
      expect(copy.primaryText).toContain("PureCeramic Mug")
      expect(copy.primaryText).not.toMatch(/\$\d+|%\s*off|discount|guaranteed/i)
      expect(copy.backgroundPrompt.toLowerCase()).toContain("no text")
      expect(copy.suggestedLayout.textPlacement).toBe("left")

      const fullCopy = generateDeterministicTemplateCopy(validRequest)
      expect(GeneratedAdCopySchema.safeParse(fullCopy).success).toBe(true)
      expect(fullCopy.primaryText).toContain("$149.99")
      expect(fullCopy.primaryText).toContain("Free Shipping")
      expect(fullCopy.callToAction).toBe("Shop AeroGlide Now")
    })

    it("defaults generateStudioAdCopy to Cloudflare primary and routes explicit Gemini backup & template cleanly", async () => {
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      try {
        const cfFetch = jest.fn().mockResolvedValue({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              success: true,
              errors: [],
              result: { response: validCopyOutput }
            })
        })

        const cfResult = await generateStudioAdCopy({
          request: validRequest,
          cloudflareAccountId: cfAccountId,
          cloudflareApiToken: cfToken,
          fetchFn: cfFetch as any
        })
        expect(cfResult.provider).toBe("cloudflare")
        expect(cfResult.modelId).toBe("@cf/meta/llama-3.3-70b-instruct-fp8-fast")
        expect(cfResult.source).toBe("ai")
        expect(cfFetch.mock.calls[0][0]).toContain("api.cloudflare.com")

        const geminiFetch = jest.fn().mockResolvedValue({
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "text/event-stream" }),
          text: async () =>
            `data: ${JSON.stringify({
              candidates: [
                { content: { parts: [{ text: JSON.stringify(validCopyOutput) }] } }
              ]
            })}\n\n`
        })

        const geminiResult = await generateStudioAdCopy({
          request: validRequest,
          provider: "gemini",
          modelId: "gemini-2.5-flash",
          geminiApiKey: geminiKey,
          fetchFn: geminiFetch as any
        })
        expect(geminiResult.provider).toBe("gemini")
        expect(geminiResult.modelId).toBe("gemini-2.5-flash")
        expect(geminiResult.source).toBe("ai")
        expect(geminiFetch.mock.calls[0][0]).toContain(
          "generativelanguage.googleapis.com"
        )

        const templateResult = await generateStudioAdCopy({
          request: validRequest,
          provider: "template"
        })
        expect(templateResult.provider).toBe("template")
        expect(templateResult.modelId).toBe(TEMPLATE_COPY_MODEL)
        expect(templateResult.source).toBe("template")
      } finally {
        infoSpy.mockRestore()
      }
    })

    it("rejects unsupported providers or provider/model mismatches and never silently fails over on Cloudflare error", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      try {
        await expect(
          generateStudioAdCopy({
            request: validRequest,
            provider: "openai" as any
          })
        ).rejects.toMatchObject({ status: 400, code: "INVALID_PROVIDER" })

        await expect(
          generateStudioAdCopy({
            request: validRequest,
            provider: "cloudflare",
            modelId: "gemini-3.8-flash",
            cloudflareAccountId: cfAccountId,
            cloudflareApiToken: cfToken
          })
        ).rejects.toMatchObject({ status: 400, code: "INVALID_MODEL" })

        const failingCfFetch = jest.fn().mockResolvedValue({
          ok: false,
          status: 401,
          statusText: "Unauthorized",
          text: async () => JSON.stringify({ errors: [{ message: "Bad token" }] })
        })

        await expect(
          generateStudioAdCopy({
            request: validRequest,
            provider: "cloudflare",
            cloudflareAccountId: cfAccountId,
            cloudflareApiToken: cfToken,
            geminiApiKey: geminiKey,
            fetchFn: failingCfFetch as any
          })
        ).rejects.toMatchObject({
          status: 400,
          code: "INVALID_API_KEY_OR_REQUEST"
        })
        expect(failingCfFetch).toHaveBeenCalledTimes(1)
        expect(failingCfFetch.mock.calls[0][0]).toContain("api.cloudflare.com")
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("distinguishes Cloudflare 3036/4006 quota, 3040 GPU capacity, 3021 rate limit, 402 billing, 403 plan/license, 400 misleading keywords, and HTTP 200 envelopes accurately", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      try {
        // 1. 429 + code 3036 -> DAILY_NEURON_QUOTA_EXHAUSTED (1 attempt, Retry-After captured)
        const fetch3036 = jest.fn().mockResolvedValue({
          ok: false,
          status: 429,
          statusText: "Too Many Requests",
          headers: new Headers({ "Retry-After": "120" }),
          text: async () =>
            JSON.stringify({
              success: false,
              errors: [{ code: 3036, message: "Account limited: daily allocation exhausted" }]
            })
        })
        await expect(
          generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            requestId: "req-cf-3036",
            fetchFn: fetch3036 as any
          })
        ).rejects.toMatchObject({
          status: 429,
          code: "DAILY_NEURON_QUOTA_EXHAUSTED",
          diagnostics: {
            upstreamStatus: 429,
            providerErrorCode: 3036,
            retryCount: 0,
            retryAfterSeconds: 120
          }
        })
        expect(fetch3036).toHaveBeenCalledTimes(1)

        // 2. 429 + code 3040 -> UPSTREAM_CAPACITY_UNAVAILABLE (503 mapped, 1 attempt / no retry on 429)
        const fetch3040 = jest.fn().mockResolvedValue({
          ok: false,
          status: 429,
          statusText: "Too Many Requests",
          text: async () =>
            JSON.stringify({
              success: false,
              errors: [{ code: 3040, message: "Capacity exceeded for model" }]
            })
        })
        let err3040: any
        try {
          await generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            requestId: "req-cf-3040",
            fetchFn: fetch3040 as any
          })
        } catch (err) {
          err3040 = err
        }
        expect(fetch3040).toHaveBeenCalledTimes(1)
        expect(err3040).toMatchObject({
          status: 503,
          code: "UPSTREAM_CAPACITY_UNAVAILABLE",
          diagnostics: {
            upstreamStatus: 429,
            providerErrorCode: 3040,
            providerReason: "Capacity exceeded for model",
            retryCount: 0
          }
        })
        expect(err3040.message).toContain("GPU capacity")
        expect(err3040.message).not.toContain("daily free Neuron quota")

        // 3. 429 + code 3021 & generic 429 without code -> RATE_LIMIT_EXCEEDED
        const fetch3021 = jest.fn().mockResolvedValue({
          ok: false,
          status: 429,
          statusText: "Too Many Requests",
          text: async () =>
            JSON.stringify({
              success: false,
              errors: [{ code: 3021, message: "Rate limit reached" }]
            })
        })
        await expect(
          generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: fetch3021 as any
          })
        ).rejects.toMatchObject({
          status: 429,
          code: "RATE_LIMIT_EXCEEDED",
          diagnostics: { upstreamStatus: 429, providerErrorCode: 3021, retryCount: 0 }
        })

        const fetchGeneric429 = jest.fn().mockResolvedValue({
          ok: false,
          status: 429,
          statusText: "Too Many Requests",
          text: async () => JSON.stringify({ success: false, errors: [{ message: "Slow down" }] })
        })
        let errGeneric429: any
        try {
          await generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: fetchGeneric429 as any
          })
        } catch (err) {
          errGeneric429 = err
        }
        expect(errGeneric429).toMatchObject({
          status: 429,
          code: "RATE_LIMIT_EXCEEDED"
        })
        expect(errGeneric429.message).not.toContain("daily free Neuron quota")

        // 4. 402 billing/payment required -> BILLING_REQUIRED
        const fetch402 = jest.fn().mockResolvedValue({
          ok: false,
          status: 402,
          statusText: "Payment Required",
          text: async () => JSON.stringify({ errors: [{ message: "Spending limit reached" }] })
        })
        let err402: any
        try {
          await generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: fetch402 as any
          })
        } catch (err) {
          err402 = err
        }
        expect(err402).toMatchObject({
          status: 402,
          code: "BILLING_REQUIRED",
          diagnostics: { upstreamStatus: 402, retryCount: 0 }
        })
        expect(err402.message).not.toContain("daily free Neuron quota")

        // 5. 403 + 5035 (paid plan) & 403 + 5016 (license) & generic 403
        await expect(
          generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: jest.fn().mockResolvedValue({
              ok: false,
              status: 403,
              statusText: "Forbidden",
              text: async () =>
                JSON.stringify({ errors: [{ code: 5035, message: "Paid plan required" }] })
            }) as any
          })
        ).rejects.toMatchObject({
          status: 403,
          code: "MODEL_PLAN_REQUIRED",
          diagnostics: { upstreamStatus: 403, providerErrorCode: 5035 }
        })

        await expect(
          generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: jest.fn().mockResolvedValue({
              ok: false,
              status: 403,
              statusText: "Forbidden",
              text: async () =>
                JSON.stringify({ errors: [{ code: 5016, message: "License required" }] })
            }) as any
          })
        ).rejects.toMatchObject({
          status: 403,
          code: "MODEL_LICENSE_REQUIRED",
          diagnostics: { upstreamStatus: 403, providerErrorCode: 5016 }
        })

        await expect(
          generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: jest.fn().mockResolvedValue({
              ok: false,
              status: 403,
              statusText: "Forbidden",
              text: async () =>
                JSON.stringify({ errors: [{ message: "Account does not have model access" }] })
            }) as any
          })
        ).rejects.toMatchObject({
          status: 403,
          code: "PERMISSION_DENIED"
        })

        // 6. 400 containing misleading keywords ("limit exceeded", "insufficient", "quota") stays INVALID_REQUEST
        const fetch400Misleading = jest.fn().mockResolvedValue({
          ok: false,
          status: 400,
          statusText: "Bad Request",
          text: async () =>
            JSON.stringify({
              errors: [
                {
                  code: 5004,
                  message: `max_tokens limit exceeded at https://api.cloudflare.com/${cfAccountId}?key=${cfToken} for ${validRequest.productDescription}`
                }
              ]
            })
        })
        let err400: any
        try {
          await generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: fetch400Misleading as any
          })
        } catch (err) {
          err400 = err
        }
        expect(fetch400Misleading).toHaveBeenCalledTimes(1)
        expect(err400).toMatchObject({
          status: 400,
          code: "INVALID_REQUEST",
          diagnostics: {
            upstreamStatus: 400,
            providerErrorCode: 5004,
            retryCount: 0
          }
        })
        expect(err400.diagnostics.providerReason).not.toContain(cfToken)
        expect(err400.diagnostics.providerReason).not.toContain(cfAccountId)
        expect(err400.diagnostics.providerReason).not.toContain(validRequest.productDescription)
        expect(err400.diagnostics.providerReason).not.toContain("https://")

        // 7. 500 with misleading "limit exceeded" retries once (bounded 2 attempts) -> UPSTREAM_SERVICE_UNAVAILABLE
        const fetch500 = jest.fn().mockResolvedValue({
          ok: false,
          status: 500,
          statusText: "Internal Server Error",
          text: async () =>
            JSON.stringify({ errors: [{ message: "Internal worker limit exceeded" }] })
        })
        const promise500 = generateCloudflareCopy({
          request: validRequest,
          accountId: cfAccountId,
          apiToken: cfToken,
          fetchFn: fetch500 as any
        })
        const captured500 = promise500.catch(err => err)
        await jest.advanceTimersByTimeAsync(2000)
        const err500 = await captured500
        expect(fetch500).toHaveBeenCalledTimes(2)
        expect(err500).toMatchObject({
          status: 502,
          code: "UPSTREAM_SERVICE_UNAVAILABLE",
          diagnostics: {
            upstreamStatus: 500,
            retryCount: 1
          }
        })

        // 8. HTTP 200 error envelope with code 3040 & unknown HTTP 418
        await expect(
          generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: jest.fn().mockResolvedValue({
              ok: true,
              status: 200,
              text: async () =>
                JSON.stringify({
                  success: false,
                  errors: [{ code: 3040, message: "Out of GPU capacity" }]
                })
            }) as any
          })
        ).rejects.toMatchObject({
          status: 503,
          code: "UPSTREAM_CAPACITY_UNAVAILABLE",
          diagnostics: {
            upstreamStatus: 200,
            providerErrorCode: 3040
          }
        })

        await expect(
          generateCloudflareCopy({
            request: validRequest,
            accountId: cfAccountId,
            apiToken: cfToken,
            fetchFn: jest.fn().mockResolvedValue({
              ok: false,
              status: 418,
              statusText: "I'm a teapot",
              text: async () => JSON.stringify({ errors: [{ message: "Unexpected upstream status" }] })
            }) as any
          })
        ).rejects.toMatchObject({
          status: 502,
          code: "UPSTREAM_API_ERROR"
        })
      } finally {
        jest.useRealTimers()
        errorSpy.mockRestore()
      }
    })
  })
})
