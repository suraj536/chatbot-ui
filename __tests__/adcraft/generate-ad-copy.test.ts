import {
  AdCopyGenerationError,
  buildAdCopySystemInstruction,
  buildAdCopyUserPrompt,
  calculateGeminiRetryDelayMs,
  cleanAndParseGeminiJson,
  createGeminiSseParser,
  DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
  DEFAULT_GEMINI_TIMEOUT_MS,
  GEMINI_THINKING_MAX_OUTPUT_TOKENS,
  GEMINI_TOTAL_ATTEMPTS,
  generateAdvertisingCopy,
  isRetryableGeminiHttpStatus,
  MAX_GEMINI_RETRY_ATTEMPTS,
  MAX_GEMINI_TIMEOUT_MS,
  MIN_GEMINI_RETRY_WINDOW_MS,
  MIN_GEMINI_TIMEOUT_MS,
  readResponseTextWithAbort,
  resolveGeminiMaxOutputTokens,
  resolveGeminiThinkingConfig,
  resolveGeminiTimeoutMs
} from "@/lib/server/adcraft/generate-ad-copy"
import {
  AD_FORMATS,
  AdCopyResponseSchema,
  AdGenerationRequest,
  AdGenerationRequestSchema,
  DEFAULT_GEMINI_MODEL,
  GEMINI_COPY_MODEL_OPTIONS,
  GeneratedAdCopySchema,
  isSupportedGeminiModel,
  resolveDefaultGeminiModel,
  SUPPORTED_GEMINI_MODELS
} from "@/types/adcraft"

describe("AdCraft AI — Phase A1 Unit Tests", () => {
  const validRequest: AdGenerationRequest = {
    productName: "AeroGlide Runner X",
    productDescription:
      "Ultra-lightweight high-performance road running shoes featuring carbon fiber bounce plates.",
    targetAudience: "Marathon runners and fitness enthusiasts aged 20-45",
    productFeatures: [
      "Responsive carbon-fiber propulsion plate",
      "Breathable engineered mesh upper",
      "All-weather durable rubber traction"
    ],
    price: "$149.99",
    offer: "Free Shipping + 10% Off First Order",
    campaignObjective: "conversions",
    platform: "instagram",
    tone: "inspirational",
    callToAction: "Shop AeroGlide Now",
    brandName: "AeroSport Gear",
    brandColors: ["#FF4500", "#1A1A1A"],
    format: "square"
  }

  const validGeminiOutput = {
    headline: "Unleash Your True Stride",
    primaryText:
      "Engineered with responsive carbon-fiber propulsion, AeroGlide Runner X turns every road into your personal track. Feel the explosive energy return from mile 1 to 26.2.",
    description: "Ultra-lightweight carbon fiber running shoe for serious runners.",
    callToAction: "Shop AeroGlide Now",
    visualDirection:
      "A dramatic low-angle shot of a sleek running track at sunrise. Soft atmospheric morning mist with glowing natural golden hour rays across the tarmac. Wide open negative space in the center for product placement.",
    backgroundPrompt:
      "Cinematic photography of a pristine running track tarmac at golden hour dawn, soft morning mist, dramatic sun flare, clean minimalist asphalt texture, expansive empty center composition, commercial athletic studio lighting, no text, no words, no footwear, no people",
    suggestedLayout: {
      textPlacement: "top",
      productPlacement: "center",
      colorPaletteSuggestion: ["#FF4500", "#1A1A1A", "#FFFFFF"]
    },
    headlineAlternatives: [
      "Engineered for Explosive Speed",
      "Feel the Carbon Bounce"
    ],
    copyAlternatives: [
      "Take your marathon training to the next level with AeroGlide Runner X. Order today with Free Shipping."
    ]
  }

  // ==========================================================================
  // 1. REQUEST VALIDATION TESTS (Zod Schema)
  // ==========================================================================
  describe("AdGenerationRequestSchema Validation", () => {
    it("successfully validates a complete, valid request", () => {
      const parsed = AdGenerationRequestSchema.safeParse(validRequest)
      expect(parsed.success).toBe(true)
    })

    it("successfully validates a minimal valid request with default fallbacks", () => {
      const minimal = {
        productName: "Simple Mug",
        productDescription: "Ceramic coffee mug that holds 12oz of hot beverages."
      }
      const parsed = AdGenerationRequestSchema.safeParse(minimal)
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.platform).toBe("instagram")
        expect(parsed.data.tone).toBe("professional")
        expect(parsed.data.format).toBe("square")
      }
    })

    it("fails when productName is missing or empty", () => {
      const invalid = { ...validRequest, productName: "" }
      const parsed = AdGenerationRequestSchema.safeParse(invalid)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.error.issues[0].path).toContain("productName")
      }
    })

    it("fails when productDescription is too short (less than 5 chars)", () => {
      const invalid = { ...validRequest, productDescription: "Shoe" }
      const parsed = AdGenerationRequestSchema.safeParse(invalid)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.error.issues[0].path).toContain("productDescription")
      }
    })

    it("fails when platform is unsupported", () => {
      const invalid = { ...validRequest, platform: "myspace" as any }
      const parsed = AdGenerationRequestSchema.safeParse(invalid)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.error.issues[0].message).toContain("Platform must be one of")
      }
    })

    it("fails when tone is unsupported", () => {
      const invalid = { ...validRequest, tone: "angry" as any }
      const parsed = AdGenerationRequestSchema.safeParse(invalid)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.error.issues[0].message).toContain("Tone must be one of")
      }
    })

    it("fails when format is unsupported", () => {
      const invalid = { ...validRequest, format: "billboard" as any }
      const parsed = AdGenerationRequestSchema.safeParse(invalid)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.error.issues[0].message).toContain("Format must be one of")
      }
    })

    it("fails when brandColors contains invalid hex formats", () => {
      const invalid = { ...validRequest, brandColors: ["not-a-color", "#123456"] }
      const parsed = AdGenerationRequestSchema.safeParse(invalid)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.error.issues[0].path).toContain("brandColors")
      }
    })

    it("fails when model is unsupported", () => {
      const invalid = { ...validRequest, model: "gpt-4-turbo" as any }
      const parsed = AdGenerationRequestSchema.safeParse(invalid)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.error.issues[0].message).toContain("Model must be one of")
      }
    })

    it("uses gemini-2.5-flash as DEFAULT_GEMINI_MODEL, retains supported alternatives, and rejects retired gemini-2.0-flash", () => {
      expect(DEFAULT_GEMINI_MODEL).toBe("gemini-2.5-flash")
      expect(SUPPORTED_GEMINI_MODELS).toContain("gemini-2.5-flash")
      expect(SUPPORTED_GEMINI_MODELS).toContain("gemini-3.8-flash")
      expect(SUPPORTED_GEMINI_MODELS).not.toContain("gemini-2.0-flash")

      const retiredModel = { ...validRequest, model: "gemini-2.0-flash" as any }
      const retiredParsed = AdGenerationRequestSchema.safeParse(retiredModel)
      expect(retiredParsed.success).toBe(false)

      const migratedModel = { ...validRequest, model: "gemini-2.5-flash" as const }
      const migratedParsed = AdGenerationRequestSchema.safeParse(migratedModel)
      expect(migratedParsed.success).toBe(true)
      if (migratedParsed.success) {
        expect(migratedParsed.data.model).toBe("gemini-2.5-flash")
      }
    })

    it("successfully validates when a supported Gemini model is specified", () => {
      const withModel = { ...validRequest, model: "gemini-2.5-pro" as const }
      const parsed = AdGenerationRequestSchema.safeParse(withModel)
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.model).toBe("gemini-2.5-pro")
      }
    })

    it("fails when oversized input exceeds limits (e.g. description > 2000 chars)", () => {
      const oversized = { ...validRequest, productDescription: "A".repeat(2001) }
      const parsed = AdGenerationRequestSchema.safeParse(oversized)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.error.issues[0].message).toContain("2000")
      }
    })
  })

  // ==========================================================================
  // 1B. OUTPUT SCHEMA VALIDATION (Integrity & Hex Codes)
  // ==========================================================================
  describe("GeneratedAdCopySchema Validation", () => {
    it("successfully validates valid generated copy with hex palette", () => {
      const parsed = GeneratedAdCopySchema.safeParse(validGeminiOutput)
      expect(parsed.success).toBe(true)
    })

    it("fails when colorPaletteSuggestion contains invalid hex codes", () => {
      const invalidPalette = {
        ...validGeminiOutput,
        suggestedLayout: {
          ...validGeminiOutput.suggestedLayout,
          colorPaletteSuggestion: ["blue", "#123456"]
        }
      }
      const parsed = GeneratedAdCopySchema.safeParse(invalidPalette)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.error.issues[0].message).toContain("valid hex code")
      }
    })

    it("accepts valid 3-digit and 6-digit hex codes in colorPaletteSuggestion", () => {
      const validPalette = {
        ...validGeminiOutput,
        suggestedLayout: {
          ...validGeminiOutput.suggestedLayout,
          colorPaletteSuggestion: ["#FFF", "#FF0000", "#1a1a1a"]
        }
      }
      const parsed = GeneratedAdCopySchema.safeParse(validPalette)
      expect(parsed.success).toBe(true)
    })
  })

  // ==========================================================================
  // 2. PROMPT BUILDING TESTS (Instruction Compliance)
  // ==========================================================================
  describe("Prompt Building & System Instructions", () => {
    it("enforces strict product accuracy rules in system instructions", () => {
      const systemInstruction = buildAdCopySystemInstruction()
      expect(systemInstruction).toContain("STRICT ACCURACY RULES")
      expect(systemInstruction).toContain("Do NOT invent product attributes")
      expect(systemInstruction).toContain("Do NOT invent false certifications")
      expect(systemInstruction).toContain("NEVER alter or misspell the provided product name")
    })

    it("enforces strict pricing and offer rules in system instructions", () => {
      const systemInstruction = buildAdCopySystemInstruction()
      expect(systemInstruction).toContain("NEVER invent a price, discount percentage")
      expect(systemInstruction).toContain("ONLY reference the price or offer if explicitly provided")
    })

    it("enforces visual background prompt rules prohibiting text in image model", () => {
      const systemInstruction = buildAdCopySystemInstruction()
      expect(systemInstruction).toContain("Visual Background Prompt Rules (FOR STABILITY AI)")
      expect(systemInstruction).toContain("MUST NEVER instruct the model to render words, letters, text overlays")
      expect(systemInstruction).toContain("negative space where the product photo and text can be composited")
    })

    it("correctly includes all campaign parameters in user prompt", () => {
      const userPrompt = buildAdCopyUserPrompt(validRequest)
      expect(userPrompt).toContain("Product Name: AeroGlide Runner X")
      expect(userPrompt).toContain("Exact Price: $149.99")
      expect(userPrompt).toContain("Exact Promotional Offer: Free Shipping + 10% Off First Order")
      expect(userPrompt).toContain("Advertising Platform: INSTAGRAM")
      expect(userPrompt).toContain("Copywriting Tone: INSPIRATIONAL")
      expect(userPrompt).toContain("Brand Name: AeroSport Gear")
      expect(userPrompt).toContain("1080x1080, Aspect Ratio 1:1")
    })
  })

  // ==========================================================================
  // 3. JSON PARSING & CLEANING TESTS
  // ==========================================================================
  describe("cleanAndParseGeminiJson", () => {
    it("parses clean JSON directly", () => {
      const parsed = cleanAndParseGeminiJson(JSON.stringify(validGeminiOutput))
      expect(parsed.headline).toBe(validGeminiOutput.headline)
    })

    it("cleans and parses JSON wrapped in markdown code blocks", () => {
      const wrapped = `\`\`\`json\n${JSON.stringify(validGeminiOutput)}\n\`\`\``
      const parsed = cleanAndParseGeminiJson(wrapped)
      expect(parsed.headline).toBe(validGeminiOutput.headline)
    })

    it("extracts JSON when surrounded by conversational prefix and suffix text", () => {
      const withChatter = `Here is your advertising copy:\n\n${JSON.stringify(validGeminiOutput)}\n\nHope this helps!`
      const parsed = cleanAndParseGeminiJson(withChatter)
      expect(parsed.headline).toBe(validGeminiOutput.headline)
    })

    it("throws AdCopyGenerationError on malformed invalid JSON", () => {
      expect(() => cleanAndParseGeminiJson("Not valid JSON at all")).toThrow(
        AdCopyGenerationError
      )
    })

    it("throws AdCopyGenerationError on empty input", () => {
      expect(() => cleanAndParseGeminiJson("")).toThrow(AdCopyGenerationError)
    })
  })

  // ==========================================================================
  // 4. GENERATION SERVICE TESTS (Mocked Gemini Execution)
  // ==========================================================================
  describe("generateAdvertisingCopy Service", () => {
    it("throws AdCopyGenerationError if API key is missing", async () => {
      await expect(
        generateAdvertisingCopy({
          request: validRequest,
          apiKey: ""
        })
      ).rejects.toThrow("Google Gemini API Key not found")
    })

    it("throws 400 INVALID_MODEL if an unsupported modelId is passed directly", async () => {
      await expect(
        generateAdvertisingCopy({
          request: validRequest,
          apiKey: "mock-gemini-key",
          modelId: "unsupported-model-xyz"
        })
      ).rejects.toThrow("Unsupported Gemini model")
    })

    it("successfully calls Gemini 3.8 Flash endpoint with JSON payload and returns validated copy on successful response", async () => {
      const mockPayload = {
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify(validGeminiOutput) }]
            }
          }
        ]
      }
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(mockPayload),
        json: async () => mockPayload
      })

      const result = await generateAdvertisingCopy({
        request: validRequest,
        apiKey: "mock-gemini-key",
        fetchFn: mockFetch as any
      })

      expect(mockFetch).toHaveBeenCalledTimes(1)
      const [calledUrl, calledInit] = mockFetch.mock.calls[0]
      expect(calledUrl).toBe(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse"
      )
      expect(calledInit.method).toBe("POST")
      expect(calledInit.headers).toEqual({
        "Content-Type": "application/json",
        "x-goog-api-key": "mock-gemini-key"
      })
      const parsedBody = JSON.parse(calledInit.body)
      expect(parsedBody.generationConfig).toEqual({
        temperature: 0.4,
        maxOutputTokens: DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
        responseMimeType: "application/json",
        thinkingConfig: {
          thinkingBudget: 0
        }
      })
      expect(parsedBody.systemInstruction?.parts?.[0]?.text).toBeTruthy()
      expect(parsedBody.contents?.[0]?.parts?.[0]?.text).toBeTruthy()

      expect(result.headline).toBe(validGeminiOutput.headline)
      expect(result.callToAction).toBe(validGeminiOutput.callToAction)
      expect(result.backgroundPrompt).toBe(validGeminiOutput.backgroundPrompt)

      // Verify the output matches the Zod schema
      const outputValidation = GeneratedAdCopySchema.safeParse(result)
      expect(outputValidation.success).toBe(true)
    })

    it("sends thinkingConfig.thinkingBudget: 0 for gemini-2.5-flash while preserving temperature and JSON mode", async () => {
      const mockPayload = {
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify(validGeminiOutput) }]
            }
          }
        ]
      }
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(mockPayload)
      })

      await generateAdvertisingCopy({
        request: validRequest,
        apiKey: "mock-gemini-key",
        modelId: "gemini-2.5-flash",
        fetchFn: mockFetch as any
      })

      const [calledUrl, calledInit] = mockFetch.mock.calls[0]
      expect(calledUrl).toBe(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse"
      )
      const parsedBody = JSON.parse(calledInit.body)
      expect(parsedBody.generationConfig).toEqual({
        temperature: 0.4,
        maxOutputTokens: DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
        responseMimeType: "application/json",
        thinkingConfig: {
          thinkingBudget: 0
        }
      })
    })

    it("omits thinkingConfig for gemini-2.5-pro and gemini-2.0-flash-lite while using thinkingLevel low for gemini-3.5-flash-lite", async () => {
      const mockPayload = {
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify(validGeminiOutput) }]
            }
          }
        ]
      }
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(mockPayload)
      })

      await generateAdvertisingCopy({
        request: validRequest,
        apiKey: "mock-gemini-key",
        modelId: "gemini-2.5-pro",
        fetchFn: mockFetch as any
      })
      expect(JSON.parse(mockFetch.mock.calls[0][1].body).generationConfig).toEqual({
        temperature: 0.4,
        maxOutputTokens: GEMINI_THINKING_MAX_OUTPUT_TOKENS,
        responseMimeType: "application/json"
      })

      await generateAdvertisingCopy({
        request: validRequest,
        apiKey: "mock-gemini-key",
        modelId: "gemini-2.0-flash-lite",
        fetchFn: mockFetch as any
      })
      expect(JSON.parse(mockFetch.mock.calls[1][1].body).generationConfig).toEqual({
        temperature: 0.4,
        maxOutputTokens: DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
        responseMimeType: "application/json"
      })

      await generateAdvertisingCopy({
        request: validRequest,
        apiKey: "mock-gemini-key",
        modelId: "gemini-3.5-flash-lite",
        fetchFn: mockFetch as any
      })
      expect(mockFetch.mock.calls[2][0]).toBe(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse"
      )
      expect(JSON.parse(mockFetch.mock.calls[2][1].body).generationConfig).toEqual({
        temperature: 0.4,
        maxOutputTokens: GEMINI_THINKING_MAX_OUTPUT_TOKENS,
        responseMimeType: "application/json",
        thinkingConfig: {
          thinkingLevel: "low"
        }
      })
    })

    it("ignores Gemini thought parts and extracts final structured JSON text", async () => {
      const mockPayload = {
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: "Internal reasoning summary not JSON" },
                { text: JSON.stringify(validGeminiOutput) }
              ]
            }
          }
        ]
      }
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(mockPayload)
      })

      const result = await generateAdvertisingCopy({
        request: validRequest,
        apiKey: "mock-gemini-key",
        fetchFn: mockFetch as any
      })

      expect(result.headline).toBe(validGeminiOutput.headline)
      expect(GeneratedAdCopySchema.safeParse(result).success).toBe(true)
    })

    it("throws 502 SCHEMA_VALIDATION_ERROR if Gemini returns missing required fields", async () => {
      const incompleteOutput = {
        headline: "Short headline"
        // missing primaryText, description, callToAction, backgroundPrompt, etc.
      }
      const mockPayload = {
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify(incompleteOutput) }]
            }
          }
        ]
      }

      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(mockPayload),
        json: async () => mockPayload
      })

      await expect(
        generateAdvertisingCopy({
          request: validRequest,
          apiKey: "mock-gemini-key",
          fetchFn: mockFetch as any
        })
      ).rejects.toThrow("schema validation")
    })

    it("handles Gemini rate limit 429 with sanitized error message and preserved status code", async () => {
      const mockErrorPayload = {
        error: {
          code: 429,
          message: "Internal quota exceeded for developer API key XYZ123.",
          status: "RESOURCE_EXHAUSTED"
        }
      }
      const mockFetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 429,
        statusText: "Too Many Requests",
        text: async () => JSON.stringify(mockErrorPayload),
        json: async () => mockErrorPayload
      })

      try {
        await generateAdvertisingCopy({
          request: validRequest,
          apiKey: "mock-gemini-key",
          fetchFn: mockFetch as any
        })
        fail("Should have thrown")
      } catch (err: any) {
        expect(err).toBeInstanceOf(AdCopyGenerationError)
        expect(err.status).toBe(429)
        expect(err.code).toBe("RATE_LIMIT_EXCEEDED")
        // Verify raw upstream error is sanitized and not leaked
        expect(err.message).toBe(
          "Google Gemini rate limit reached or quota exhausted. Please check your account quota or try again later."
        )
        expect(err.message).not.toContain("XYZ123")
      }
    })

    it("handles Gemini 400/401/403 with sanitized error message", async () => {
      const mockErrorPayload = {
        error: {
          code: 400,
          message: "API_KEY_INVALID: User key invalid for project 987654.",
          status: "INVALID_ARGUMENT"
        }
      }
      const mockFetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 400,
        statusText: "Bad Request",
        text: async () => JSON.stringify(mockErrorPayload),
        json: async () => mockErrorPayload
      })

      try {
        await generateAdvertisingCopy({
          request: validRequest,
          apiKey: "mock-gemini-key",
          fetchFn: mockFetch as any
        })
        fail("Should have thrown")
      } catch (err: any) {
        expect(err).toBeInstanceOf(AdCopyGenerationError)
        expect(err.status).toBe(400)
        expect(err.code).toBe("INVALID_API_KEY_OR_REQUEST")
        expect(err.message).toBe(
          "Invalid or unauthorized Google Gemini API request. Please verify your API key in profile settings."
        )
        expect(err.message).not.toContain("987654")
      }
    })

    it("handles Gemini 500/503 with sanitized service unavailable message", async () => {
      const mockErrorPayload = {
        error: {
          code: 503,
          message: "Backend cluster error in region us-central1.",
          status: "UNAVAILABLE"
        }
      }
      const mockFetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        text: async () => JSON.stringify(mockErrorPayload),
        json: async () => mockErrorPayload
      })

      try {
        await generateAdvertisingCopy({
          request: validRequest,
          apiKey: "mock-gemini-key",
          fetchFn: mockFetch as any
        })
        fail("Should have thrown")
      } catch (err: any) {
        expect(err).toBeInstanceOf(AdCopyGenerationError)
        expect(err.status).toBe(502)
        expect(err.code).toBe("UPSTREAM_SERVICE_UNAVAILABLE")
        expect(err.message).toBe(
          "Google Gemini service is temporarily unavailable. Please try again shortly."
        )
        expect(err.message).not.toContain("us-central1")
      }
    })

    it("handles malformed non-JSON upstream HTTP response body with 502 MALFORMED_AI_RESPONSE", async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => "<html><body>502 Bad Gateway</body></html>",
        json: async () => {
          throw new SyntaxError("Unexpected token <")
        }
      })

      try {
        await generateAdvertisingCopy({
          request: validRequest,
          apiKey: "mock-gemini-key",
          fetchFn: mockFetch as any
        })
        fail("Should have thrown")
      } catch (err: any) {
        expect(err).toBeInstanceOf(AdCopyGenerationError)
        expect(err.status).toBe(502)
        expect(err.code).toBe("MALFORMED_AI_RESPONSE")
        expect(err.message).toBe(
          "Gemini returned an invalid or unparseable response. Please try again."
        )
      }
    })

    it("handles network connection failures appropriately with 502 status", async () => {
      const mockFetch = jest
        .fn()
        .mockRejectedValue(new Error("Connection refused to generativelanguage.googleapis.com"))

      try {
        await generateAdvertisingCopy({
          request: validRequest,
          apiKey: "mock-gemini-key",
          fetchFn: mockFetch as any
        })
        fail("Should have thrown")
      } catch (err: any) {
        expect(err).toBeInstanceOf(AdCopyGenerationError)
        expect(err.status).toBe(502)
        expect(err.code).toBe("UPSTREAM_NETWORK_ERROR")
      }
    })

    it("handles upstream request timeout with 504 TIMEOUT status", async () => {
      const abortError = new Error("The user aborted a request.")
      abortError.name = "AbortError"
      const mockFetch = jest.fn().mockRejectedValue(abortError)

      try {
        await generateAdvertisingCopy({
          request: validRequest,
          apiKey: "mock-gemini-key",
          fetchFn: mockFetch as any
        })
        fail("Should have thrown")
      } catch (err: any) {
        expect(err).toBeInstanceOf(AdCopyGenerationError)
        expect(err.status).toBe(504)
        expect(err.code).toBe("TIMEOUT")
        expect(err.message).toContain("timed out after 45 seconds")
      }
    })
  })

  // ==========================================================================
  // 5. API RESPONSE CONTRACT VALIDATION
  // ==========================================================================
  describe("AdCopyResponse Contract", () => {
    it("validates the complete standardized HTTP response contract", () => {
      const formatMeta = AD_FORMATS.square
      const fullResponse = {
        success: true,
        data: {
          copy: validGeminiOutput,
          platform: "instagram",
          format: {
            name: formatMeta.name,
            label: formatMeta.label,
            width: formatMeta.width,
            height: formatMeta.height,
            aspectRatio: formatMeta.aspectRatio
          },
          metadata: {
            model: "gemini-3.8-flash",
            generatedAt: new Date().toISOString(),
            productName: validRequest.productName,
            brandName: validRequest.brandName
          }
        }
      }

      const responseValidation = AdCopyResponseSchema.safeParse(fullResponse)
      expect(responseValidation.success).toBe(true)
    })
  })

  // ==========================================================================
  // 6. DIAGNOSTIC LOGGING, SANITIZATION & CORRELATION TESTS (CHECKPOINT 2)
  // ==========================================================================
  describe("Checkpoint 2 — Gemini Diagnostic Logging & Sanitization", () => {
    const sensitiveKey = "AIzaSyMockedSecretGeminiKey_XYZ987"

    it("maps upstream 404 to 404 MODEL_NOT_AVAILABLE with clear guidance and logs sanitized summary without leaking secrets or payloads", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const mockFetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: async () =>
          JSON.stringify({
            error: {
              code: 404,
              status: "NOT_FOUND",
              message: `models/gemini-2.5-flash not found for key ${sensitiveKey} at https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${sensitiveKey}`
            }
          })
      })

      try {
        await expect(
          generateAdvertisingCopy({
            request: validRequest,
            apiKey: sensitiveKey,
            modelId: "gemini-2.5-flash",
            requestId: "req-corr-404",
            fetchFn: mockFetch as any
          })
        ).rejects.toMatchObject({
          status: 404,
          code: "MODEL_NOT_AVAILABLE",
          message:
            "Selected Gemini model 'gemini-2.5-flash' is unavailable or not enabled for your API project. Please select another supported Gemini model."
        })

        expect(errorSpy).toHaveBeenCalledWith(
          "Upstream Gemini API error encountered:",
          expect.objectContaining({
            requestId: "req-corr-404",
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            errorCategory: "MODEL_NOT_AVAILABLE",
            upstreamStatus: 404,
            upstreamErrorStatus: "NOT_FOUND",
            mappedStatus: 404,
            durationMs: expect.any(Number)
          })
        )

        const serializedLogs = JSON.stringify(errorSpy.mock.calls)
        expect(serializedLogs).not.toContain(sensitiveKey)
        expect(serializedLogs).not.toContain("generativelanguage.googleapis.com")
        expect(serializedLogs).not.toContain(validRequest.productDescription)
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("logs upstream HTTP status and sanitized summary for unmapped 5xx errors as 502 UPSTREAM_API_ERROR without leaking secrets", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const mockFetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 502,
        statusText: "Bad Gateway",
        text: async () =>
          JSON.stringify({
            error: {
              code: 502,
              status: "BAD_GATEWAY",
              message: `Upstream gateway failed with key ${sensitiveKey}`
            }
          })
      })

      try {
        await expect(
          generateAdvertisingCopy({
            request: validRequest,
            apiKey: sensitiveKey,
            modelId: "gemini-3.8-flash",
            requestId: "req-corr-502",
            fetchFn: mockFetch as any
          })
        ).rejects.toMatchObject({
          status: 502,
          code: "UPSTREAM_API_ERROR",
          message:
            "Google Gemini service is temporarily unavailable. Please try again shortly."
        })

        expect(errorSpy).toHaveBeenCalledWith(
          "Upstream Gemini API error encountered:",
          expect.objectContaining({
            requestId: "req-corr-502",
            provider: "Google Gemini",
            modelId: "gemini-3.8-flash",
            errorCategory: "UPSTREAM_API_ERROR",
            upstreamStatus: 502,
            mappedStatus: 502
          })
        )

        const serializedLogs = JSON.stringify(errorSpy.mock.calls)
        expect(serializedLogs).not.toContain(sensitiveKey)
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("logs safe network error cause fields without logging raw exception objects, URLs, headers, or API keys", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const networkError: any = new TypeError(
        `fetch failed calling https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${sensitiveKey}`
      )
      networkError.cause = {
        code: "ENOTFOUND",
        errno: -3008,
        syscall: "getaddrinfo",
        secretHeader: `x-goog-api-key: ${sensitiveKey}`
      }
      networkError.config = {
        headers: { "x-goog-api-key": sensitiveKey, Authorization: "Bearer tok-secret" }
      }

      const mockFetch = jest.fn().mockRejectedValue(networkError)

      try {
        await expect(
          generateAdvertisingCopy({
            request: validRequest,
            apiKey: sensitiveKey,
            requestId: "req-corr-net",
            fetchFn: mockFetch as any
          })
        ).rejects.toMatchObject({
          status: 502,
          code: "UPSTREAM_NETWORK_ERROR"
        })

        expect(errorSpy).toHaveBeenCalledWith(
          "AdCraft Gemini network failure:",
          expect.objectContaining({
            requestId: "req-corr-net",
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            errorCategory: "UPSTREAM_NETWORK_ERROR",
            upstreamStatus: null,
            mappedStatus: 502,
            durationMs: expect.any(Number),
            errorName: "TypeError",
            causeCode: "ENOTFOUND",
            causeErrno: -3008,
            causeSyscall: "getaddrinfo"
          })
        )

        const serializedLogs = JSON.stringify(errorSpy.mock.calls)
        expect(serializedLogs).not.toContain(sensitiveKey)
        expect(serializedLogs).not.toContain("tok-secret")
        expect(serializedLogs).not.toContain("secretHeader")
        expect(serializedLogs).not.toContain("generativelanguage.googleapis.com")
        expect(serializedLogs).not.toContain(validRequest.productDescription)
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("logs error category and request ID for malformed response and schema failures without logging Gemini copy or user inputs", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})

      const malformedFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          `SECRET_GEMINI_RAW_OUTPUT_${validGeminiOutput.headline}_${sensitiveKey}`
      })

      const schemaInvalidPayload = {
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    ...validGeminiOutput,
                    headline: "UNIQUE_GENERATED_HEADLINE_DO_NOT_LOG",
                    primaryText: "Hi"
                  })
                }
              ]
            }
          }
        ]
      }
      const schemaFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(schemaInvalidPayload)
      })

      try {
        await expect(
          generateAdvertisingCopy({
            request: validRequest,
            apiKey: sensitiveKey,
            requestId: "req-corr-malformed",
            fetchFn: malformedFetch as any
          })
        ).rejects.toMatchObject({
          status: 502,
          code: "MALFORMED_AI_RESPONSE"
        })

        await expect(
          generateAdvertisingCopy({
            request: validRequest,
            apiKey: sensitiveKey,
            requestId: "req-corr-schema",
            fetchFn: schemaFetch as any
          })
        ).rejects.toMatchObject({
          status: 502,
          code: "SCHEMA_VALIDATION_ERROR"
        })

        expect(errorSpy).toHaveBeenCalledWith(
          "Gemini returned non-JSON response:",
          expect.objectContaining({
            requestId: "req-corr-malformed",
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            errorCategory: "MALFORMED_AI_RESPONSE",
            upstreamStatus: 200,
            mappedStatus: 502
          })
        )

        expect(errorSpy).toHaveBeenCalledWith(
          "Gemini output schema validation failed:",
          expect.objectContaining({
            requestId: "req-corr-schema",
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            errorCategory: "SCHEMA_VALIDATION_ERROR",
            upstreamStatus: 200,
            mappedStatus: 502,
            issueCount: 1,
            failedFields: [{ field: "primaryText", code: "too_small" }]
          })
        )

        const serializedLogs = JSON.stringify(errorSpy.mock.calls)
        expect(serializedLogs).not.toContain("SECRET_GEMINI_RAW_OUTPUT")
        expect(serializedLogs).not.toContain("UNIQUE_GENERATED_HEADLINE_DO_NOT_LOG")
        expect(serializedLogs).not.toContain(validGeminiOutput.headline)
        expect(serializedLogs).not.toContain(validRequest.productDescription)
        expect(serializedLogs).not.toContain(sensitiveKey)
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("preserves 504 TIMEOUT logging and client behavior on AbortError", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const abortErr = new Error("The operation was aborted.")
      abortErr.name = "AbortError"
      const mockFetch = jest.fn().mockRejectedValue(abortErr)

      try {
        await expect(
          generateAdvertisingCopy({
            request: validRequest,
            apiKey: sensitiveKey,
            requestId: "req-corr-timeout",
            fetchFn: mockFetch as any
          })
        ).rejects.toMatchObject({
          status: 504,
          code: "TIMEOUT",
          message: "Gemini API request timed out after 45 seconds. Please try again."
        })

        expect(errorSpy).toHaveBeenCalledWith(
          "AdCraft Gemini timeout:",
          expect.objectContaining({
            requestId: "req-corr-timeout",
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            errorCategory: "TIMEOUT",
            upstreamStatus: null,
            mappedStatus: 504,
            timeoutMs: DEFAULT_GEMINI_TIMEOUT_MS,
            errorName: "AbortError"
          })
        )
      } finally {
        errorSpy.mockRestore()
      }
    })
  })

  // ==========================================================================
  // 7. LATENCY, BOUNDED TIMEOUT LIFECYCLE & SUCCESS DIAGNOSTICS (CKPT 3.2)
  // ==========================================================================
  describe("Checkpoint 3.2 — Bounded Timeout Lifecycle & Completion Diagnostics", () => {
    const sensitiveKey = "AIzaSyMockedSecretGeminiKey_XYZ987"
    const originalEnvTimeout = process.env.ADCRAFT_GEMINI_TIMEOUT_MS

    afterEach(() => {
      jest.useRealTimers()
      if (originalEnvTimeout === undefined) {
        delete process.env.ADCRAFT_GEMINI_TIMEOUT_MS
      } else {
        process.env.ADCRAFT_GEMINI_TIMEOUT_MS = originalEnvTimeout
      }
    })

    it("resolves default 45s timeout and clamps explicit and env overrides within safe bounds", () => {
      delete process.env.ADCRAFT_GEMINI_TIMEOUT_MS
      expect(DEFAULT_GEMINI_TIMEOUT_MS).toBe(45000)
      expect(resolveGeminiTimeoutMs()).toBe(45000)
      expect(resolveGeminiTimeoutMs(100)).toBe(MIN_GEMINI_TIMEOUT_MS)
      expect(resolveGeminiTimeoutMs(120000)).toBe(MAX_GEMINI_TIMEOUT_MS)
      expect(resolveGeminiTimeoutMs(30000)).toBe(30000)

      process.env.ADCRAFT_GEMINI_TIMEOUT_MS = "1000"
      expect(resolveGeminiTimeoutMs()).toBe(MIN_GEMINI_TIMEOUT_MS)

      process.env.ADCRAFT_GEMINI_TIMEOUT_MS = "999999"
      expect(resolveGeminiTimeoutMs()).toBe(MAX_GEMINI_TIMEOUT_MS)

      process.env.ADCRAFT_GEMINI_TIMEOUT_MS = "32000"
      expect(resolveGeminiTimeoutMs()).toBe(32000)

      process.env.ADCRAFT_GEMINI_TIMEOUT_MS = "not-a-number"
      expect(resolveGeminiTimeoutMs()).toBe(45000)
    })

    it("logs safe completion metadata on 200 success and cleans up timeout timer before exit", async () => {
      jest.useFakeTimers()
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const mockPayload = {
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify(validGeminiOutput) }]
            }
          }
        ]
      }
      const mockFetch = jest.fn().mockImplementation(
        () =>
          new Promise(resolve => {
            setTimeout(() => {
              resolve({
                ok: true,
                status: 200,
                text: async () => JSON.stringify(mockPayload)
              })
            }, 500)
          })
      )

      try {
        const promise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: sensitiveKey,
          requestId: "req-corr-success",
          fetchFn: mockFetch as any
        })

        // Deadline timer + delayed mock fetch timer
        expect(jest.getTimerCount()).toBe(2)

        await jest.advanceTimersByTimeAsync(500)
        const result = await promise

        expect(result.headline).toBe(validGeminiOutput.headline)
        // Both timers must be cleared once response completes before deadline
        expect(jest.getTimerCount()).toBe(0)

        expect(infoSpy).toHaveBeenCalledWith(
          "AdCraft Gemini copy completed:",
          expect.objectContaining({
            requestId: "req-corr-success",
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            upstreamStatus: 200,
            mappedStatus: 200,
            durationMs: expect.any(Number)
          })
        )

        const serializedLogs = JSON.stringify(infoSpy.mock.calls)
        expect(serializedLogs).not.toContain(sensitiveKey)
        expect(serializedLogs).not.toContain(validRequest.productDescription)
        expect(serializedLogs).not.toContain(validGeminiOutput.headline)
        expect(serializedLogs).not.toContain("generativelanguage.googleapis.com")
      } finally {
        infoSpy.mockRestore()
      }
    })

    it("aborts an unresolved fetch at the 45s timer expiration via AbortController and cleans up timers", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      let capturedSignal: AbortSignal | undefined

      const hangingFetch = jest.fn().mockImplementation((_url: string, init: any) => {
        capturedSignal = init?.signal
        return new Promise((_resolve, reject) => {
          capturedSignal?.addEventListener("abort", () => {
            const abortErr = new Error("Aborted by signal")
            abortErr.name = "AbortError"
            reject(abortErr)
          })
        })
      })

      try {
        const promise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: sensitiveKey,
          requestId: "req-corr-timer-fetch",
          fetchFn: hangingFetch as any
        })

        const rejectionExpectation = expect(promise).rejects.toMatchObject({
          status: 504,
          code: "TIMEOUT",
          message: "Gemini API request timed out after 45 seconds. Please try again."
        })

        expect(capturedSignal?.aborted).toBe(false)
        await jest.advanceTimersByTimeAsync(45000)
        await rejectionExpectation

        expect(capturedSignal?.aborted).toBe(true)
        expect(jest.getTimerCount()).toBe(0)
        expect(errorSpy).toHaveBeenCalledWith(
          "AdCraft Gemini timeout:",
          expect.objectContaining({
            requestId: "req-corr-timer-fetch",
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            errorCategory: "TIMEOUT",
            upstreamStatus: null,
            mappedStatus: 504,
            timeoutMs: 45000,
            phase: "fetch"
          })
        )
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("enforces the same deadline during response.text() body reading and logs phase response_body", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})

      const slowBodyFetch = jest.fn().mockImplementation(
        () =>
          new Promise(resolve => {
            setTimeout(() => {
              resolve({
                ok: true,
                status: 200,
                text: () => new Promise(() => {}) // Hangs while reading response body
              })
            }, 1000)
          })
      )

      try {
        const promise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: sensitiveKey,
          requestId: "req-corr-timer-body",
          timeoutMs: 10000,
          fetchFn: slowBodyFetch as any
        })

        const rejectionExpectation = expect(promise).rejects.toMatchObject({
          status: 504,
          code: "TIMEOUT",
          message: "Gemini API request timed out after 10 seconds. Please try again."
        })

        await jest.advanceTimersByTimeAsync(10000)
        await rejectionExpectation

        expect(jest.getTimerCount()).toBe(0)
        expect(errorSpy).toHaveBeenCalledWith(
          "AdCraft Gemini timeout:",
          expect.objectContaining({
            requestId: "req-corr-timer-body",
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            errorCategory: "TIMEOUT",
            upstreamStatus: 200,
            mappedStatus: 504,
            timeoutMs: 10000,
            phase: "response_body"
          })
        )
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("classifies non-abort response.text() stream failures as 502 UPSTREAM_NETWORK_ERROR and clears timers", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const streamErr: any = new TypeError("Premature close while reading stream")
      streamErr.cause = { code: "ECONNRESET", errno: -104, syscall: "read" }

      const brokenBodyFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: jest.fn().mockRejectedValue(streamErr)
      })

      try {
        await expect(
          generateAdvertisingCopy({
            request: validRequest,
            apiKey: sensitiveKey,
            requestId: "req-corr-stream-err",
            fetchFn: brokenBodyFetch as any
          })
        ).rejects.toMatchObject({
          status: 502,
          code: "UPSTREAM_NETWORK_ERROR"
        })

        expect(jest.getTimerCount()).toBe(0)
        expect(errorSpy).toHaveBeenCalledWith(
          "AdCraft Gemini response read failure:",
          expect.objectContaining({
            requestId: "req-corr-stream-err",
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            errorCategory: "UPSTREAM_NETWORK_ERROR",
            upstreamStatus: 200,
            mappedStatus: 502,
            errorName: "TypeError",
            causeCode: "ECONNRESET"
          })
        )
      } finally {
        errorSpy.mockRestore()
      }
    })
  })

  // ==========================================================================
  // 8. SERVER DEFAULT MODEL RESOLUTION & THINKING HELPERS (CHECKPOINT 3.4)
  // ==========================================================================
  describe("Checkpoint 3.4 — Gemini Registry, Server Default Resolver & Thinking Helper", () => {
    const originalEnvModel = process.env.ADCRAFT_GEMINI_MODEL

    afterEach(() => {
      if (originalEnvModel === undefined) {
        delete process.env.ADCRAFT_GEMINI_MODEL
      } else {
        process.env.ADCRAFT_GEMINI_MODEL = originalEnvModel
      }
    })

    it("includes gemini-2.5-flash as first option and preserves alternative Gemini models", () => {
      expect(SUPPORTED_GEMINI_MODELS).toEqual([
        "gemini-2.5-flash",
        "gemini-3.8-flash",
        "gemini-3.5-flash-lite",
        "gemini-2.5-pro",
        "gemini-2.0-flash-lite"
      ])
      expect(GEMINI_COPY_MODEL_OPTIONS.map(o => o.id)).toEqual([
        ...SUPPORTED_GEMINI_MODELS
      ])
      expect(isSupportedGeminiModel("gemini-2.5-flash")).toBe(true)
      expect(isSupportedGeminiModel("gemini-3.5-flash-lite")).toBe(true)
      expect(isSupportedGeminiModel("gemini-2.0-flash")).toBe(false)
      expect(isSupportedGeminiModel(null)).toBe(false)
    })

    it("resolves valid ADCRAFT_GEMINI_MODEL env overrides and safely falls back to DEFAULT_GEMINI_MODEL (gemini-2.5-flash) on invalid/empty values", () => {
      delete process.env.ADCRAFT_GEMINI_MODEL
      expect(resolveDefaultGeminiModel()).toBe("gemini-2.5-flash")
      expect(resolveDefaultGeminiModel()).toBe(DEFAULT_GEMINI_MODEL)

      process.env.ADCRAFT_GEMINI_MODEL = "  gemini-3.8-flash  "
      expect(resolveDefaultGeminiModel()).toBe("gemini-3.8-flash")

      process.env.ADCRAFT_GEMINI_MODEL = "gemini-3.5-flash-lite"
      expect(resolveDefaultGeminiModel()).toBe("gemini-3.5-flash-lite")

      process.env.ADCRAFT_GEMINI_MODEL = ""
      expect(resolveDefaultGeminiModel()).toBe("gemini-2.5-flash")

      process.env.ADCRAFT_GEMINI_MODEL = "gemini-2.0-flash"
      expect(resolveDefaultGeminiModel()).toBe("gemini-2.5-flash")

      process.env.ADCRAFT_GEMINI_MODEL = "unsupported-model-123"
      expect(resolveDefaultGeminiModel()).toBe("gemini-2.5-flash")
    })

    it("selects model-specific thinkingConfig cleanly without incompatible parameters", () => {
      expect(resolveGeminiThinkingConfig("gemini-3.8-flash")).toEqual({
        thinkingLevel: "low"
      })
      expect(resolveGeminiThinkingConfig("gemini-3.5-flash-lite")).toEqual({
        thinkingLevel: "low"
      })
      expect(resolveGeminiThinkingConfig("gemini-2.5-flash")).toEqual({
        thinkingBudget: 0
      })
      expect(resolveGeminiThinkingConfig("gemini-2.5-pro")).toBeUndefined()
      expect(resolveGeminiThinkingConfig("gemini-2.0-flash-lite")).toBeUndefined()
    })
  })

  // ==========================================================================
  // 9. BOUNDED RETRY RECOVERY, OVERALL DEADLINE & DIAGNOSTICS (CHECKPOINT 3.6)
  // ==========================================================================
  describe("Checkpoint 3.6 — Gemini 503/500 Bounded Retry & Safe Diagnostics", () => {
    const sensitiveKey = "AIzaSyMockedSecretRetryKey_XYZ503"

    afterEach(() => {
      jest.useRealTimers()
    })

    it("calculates jittered exponential retry delays strictly within remaining request deadline", () => {
      expect(isRetryableGeminiHttpStatus(500)).toBe(true)
      expect(isRetryableGeminiHttpStatus(503)).toBe(true)
      expect(isRetryableGeminiHttpStatus(400)).toBe(false)
      expect(isRetryableGeminiHttpStatus(401)).toBe(false)
      expect(isRetryableGeminiHttpStatus(403)).toBe(false)
      expect(isRetryableGeminiHttpStatus(404)).toBe(false)
      expect(isRetryableGeminiHttpStatus(429)).toBe(false)
      expect(isRetryableGeminiHttpStatus(502)).toBe(false)

      expect(
        calculateGeminiRetryDelayMs(1, 10000, { randomFn: () => 0 })
      ).toBe(250)
      expect(
        calculateGeminiRetryDelayMs(1, 10000, { randomFn: () => 1 })
      ).toBe(500)
      expect(
        calculateGeminiRetryDelayMs(2, 10000, { randomFn: () => 1 })
      ).toBe(1000)
      expect(
        calculateGeminiRetryDelayMs(1, MIN_GEMINI_RETRY_WINDOW_MS + 100, {
          randomFn: () => 1
        })
      ).toBeNull()
      expect(calculateGeminiRetryDelayMs(1, 0)).toBeNull()
    })

    it("recovers cleanly when upstream HTTP 503 succeeds on retry without switching models", async () => {
      jest.useFakeTimers()
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})

      const mockPayload = {
        candidates: [
          { content: { parts: [{ text: JSON.stringify(validGeminiOutput) }] } }
        ]
      }
      const mockFetch = jest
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
                message:
                  "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later."
              }
            })
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 503,
          statusText: "Service Unavailable",
          text: async () =>
            JSON.stringify({
              error: { code: 503, status: "UNAVAILABLE", message: "High demand" }
            })
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          text: async () => JSON.stringify(mockPayload)
        })

      try {
        const promise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: sensitiveKey,
          modelId: "gemini-3.5-flash-lite",
          requestId: "req-503-recover",
          fetchFn: mockFetch as any
        })

        await jest.advanceTimersByTimeAsync(3000)
        const result = await promise

        expect(result.headline).toBe(validGeminiOutput.headline)
        expect(mockFetch).toHaveBeenCalledTimes(3)
        expect(jest.getTimerCount()).toBe(0)

        for (const [calledUrl, calledInit] of mockFetch.mock.calls) {
          expect(calledUrl).toBe(
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse"
          )
          expect(JSON.parse(calledInit.body).generationConfig.thinkingConfig).toEqual({
            thinkingLevel: "low"
          })
        }

        expect(errorSpy).toHaveBeenCalledWith(
          "Upstream Gemini API error encountered:",
          expect.objectContaining({
            requestId: "req-503-recover",
            modelId: "gemini-3.5-flash-lite",
            attempt: 1,
            maxAttempts: GEMINI_TOTAL_ATTEMPTS,
            willRetry: true,
            upstreamStatus: 503,
            errorCategory: "UPSTREAM_SERVICE_UNAVAILABLE"
          })
        )
        expect(infoSpy).toHaveBeenCalledWith(
          "AdCraft Gemini copy completed:",
          expect.objectContaining({
            requestId: "req-503-recover",
            modelId: "gemini-3.5-flash-lite",
            attempt: 3,
            maxAttempts: GEMINI_TOTAL_ATTEMPTS,
            mappedStatus: 200
          })
        )
      } finally {
        infoSpy.mockRestore()
        errorSpy.mockRestore()
      }
    })

    it("recovers cleanly when upstream HTTP 500 is followed by HTTP 200", async () => {
      jest.useFakeTimers()
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})

      const mockPayload = {
        candidates: [
          { content: { parts: [{ text: JSON.stringify(validGeminiOutput) }] } }
        ]
      }
      const mockFetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          statusText: "Internal Server Error",
          text: async () =>
            JSON.stringify({
              error: { code: 500, status: "INTERNAL", message: "Transient backend error" }
            })
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          text: async () => JSON.stringify(mockPayload)
        })

      try {
        const promise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: sensitiveKey,
          modelId: "gemini-2.5-flash",
          requestId: "req-500-recover",
          fetchFn: mockFetch as any
        })

        await jest.advanceTimersByTimeAsync(2000)
        const result = await promise

        expect(result.headline).toBe(validGeminiOutput.headline)
        expect(mockFetch).toHaveBeenCalledTimes(2)
        expect(mockFetch.mock.calls[0][0]).toContain("gemini-2.5-flash")
        expect(mockFetch.mock.calls[1][0]).toContain("gemini-2.5-flash")
        expect(jest.getTimerCount()).toBe(0)
        expect(infoSpy).toHaveBeenCalledWith(
          "AdCraft Gemini copy completed:",
          expect.objectContaining({
            requestId: "req-500-recover",
            modelId: "gemini-2.5-flash",
            attempt: 2
          })
        )
      } finally {
        infoSpy.mockRestore()
        errorSpy.mockRestore()
      }
    })

    it("exhausts at 3 total attempts on persistent HTTP 503, throws 502 UPSTREAM_SERVICE_UNAVAILABLE, and logs safely without secrets", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})

      const mockFetch = jest.fn().mockImplementation(async () => ({
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        text: async () =>
          `<html>503 overload for ${validRequest.productDescription} using key=${sensitiveKey} at https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${sensitiveKey}</html>`
      }))

      try {
        const promise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: sensitiveKey,
          modelId: "gemini-3.8-flash",
          requestId: "req-503-exhausted",
          fetchFn: mockFetch as any
        })

        const rejectionExpectation = expect(promise).rejects.toMatchObject({
          status: 502,
          code: "UPSTREAM_SERVICE_UNAVAILABLE",
          message:
            "Google Gemini service is temporarily unavailable. Please try again shortly."
        })

        await jest.advanceTimersByTimeAsync(5000)
        await rejectionExpectation

        expect(mockFetch).toHaveBeenCalledTimes(1 + MAX_GEMINI_RETRY_ATTEMPTS)
        expect(jest.getTimerCount()).toBe(0)

        expect(errorSpy).toHaveBeenCalledWith(
          "Upstream Gemini API error encountered:",
          expect.objectContaining({
            requestId: "req-503-exhausted",
            modelId: "gemini-3.8-flash",
            attempt: 3,
            maxAttempts: 3,
            willRetry: false,
            upstreamStatus: 503
          })
        )

        const serializedLogs = JSON.stringify(errorSpy.mock.calls)
        expect(serializedLogs).not.toContain(sensitiveKey)
        expect(serializedLogs).not.toContain("generativelanguage.googleapis.com")
        expect(serializedLogs).not.toContain(validRequest.productDescription)
        expect(serializedLogs).not.toContain(validRequest.productName)
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("skips retry when insufficient budget remains within single overall deadline", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})

      const slowFailingFetch = jest.fn().mockImplementation(
        () =>
          new Promise(resolve => {
            setTimeout(() => {
              resolve({
                ok: false,
                status: 503,
                statusText: "Service Unavailable",
                text: async () =>
                  JSON.stringify({
                    error: { code: 503, status: "UNAVAILABLE", message: "High demand" }
                  })
              })
            }, 3500)
          })
      )

      try {
        const promise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: sensitiveKey,
          modelId: "gemini-3.8-flash",
          requestId: "req-budget-skip",
          timeoutMs: 5000,
          fetchFn: slowFailingFetch as any
        })

        const rejectionExpectation = expect(promise).rejects.toMatchObject({
          status: 502,
          code: "UPSTREAM_SERVICE_UNAVAILABLE"
        })

        await jest.advanceTimersByTimeAsync(3500)
        await rejectionExpectation

        expect(slowFailingFetch).toHaveBeenCalledTimes(1)
        expect(jest.getTimerCount()).toBe(0)
        expect(errorSpy).toHaveBeenCalledWith(
          "Upstream Gemini API error encountered:",
          expect.objectContaining({
            requestId: "req-budget-skip",
            attempt: 1,
            willRetry: false,
            retrySkippedReason: "insufficient_budget",
            upstreamStatus: 503
          })
        )
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("enforces a single overall request deadline across retries and returns 504 TIMEOUT cleanly", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})

      let attemptCount = 0
      const mockFetch = jest.fn().mockImplementation((_url: string, init: any) => {
        attemptCount += 1
        if (attemptCount === 1) {
          return new Promise(resolve => {
            setTimeout(() => {
              resolve({
                ok: false,
                status: 503,
                statusText: "Service Unavailable",
                text: async () =>
                  JSON.stringify({
                    error: { code: 503, status: "UNAVAILABLE", message: "Overloaded" }
                  })
              })
            }, 2500)
          })
        }
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const abortErr = new Error("Aborted by overall deadline")
            abortErr.name = "AbortError"
            reject(abortErr)
          })
        })
      })

      try {
        const promise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: sensitiveKey,
          modelId: "gemini-3.8-flash",
          requestId: "req-overall-deadline",
          timeoutMs: 5500,
          fetchFn: mockFetch as any
        })

        const rejectionExpectation = expect(promise).rejects.toMatchObject({
          status: 504,
          code: "TIMEOUT",
          message: "Gemini API request timed out after 6 seconds. Please try again."
        })

        // Advance through attempt 1 (2500ms) + retry backoff (<= 500ms) + remaining overall deadline (up to 5500ms total)
        await jest.advanceTimersByTimeAsync(5500)
        await rejectionExpectation

        expect(mockFetch).toHaveBeenCalledTimes(2)
        expect(jest.getTimerCount()).toBe(0)
        expect(errorSpy).toHaveBeenCalledWith(
          "AdCraft Gemini timeout:",
          expect.objectContaining({
            requestId: "req-overall-deadline",
            attempt: 2,
            maxAttempts: 3,
            errorCategory: "TIMEOUT",
            mappedStatus: 504,
            timeoutMs: 5500,
            phase: "fetch"
          })
        )
      } finally {
        errorSpy.mockRestore()
      }
    })

    it.each([
      [400, "INVALID_ARGUMENT", 400, "INVALID_REQUEST"],
      [401, "UNAUTHENTICATED", 400, "INVALID_API_KEY_OR_REQUEST"],
      [403, "PERMISSION_DENIED", 400, "INVALID_API_KEY_OR_REQUEST"],
      [404, "NOT_FOUND", 404, "MODEL_NOT_AVAILABLE"],
      [429, "RESOURCE_EXHAUSTED", 429, "RATE_LIMIT_EXCEEDED"]
    ])(
      "does not retry non-transient HTTP %i response",
      async (upstreamStatus, upstreamErrorStatus, expectedStatus, expectedCode) => {
        const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
        const mockFetch = jest.fn().mockResolvedValue({
          ok: false,
          status: upstreamStatus,
          statusText: upstreamErrorStatus,
          text: async () =>
            JSON.stringify({
              error: {
                code: upstreamStatus,
                status: upstreamErrorStatus,
                message: `Error ${upstreamStatus}`
              }
            })
        })

        try {
          await expect(
            generateAdvertisingCopy({
              request: validRequest,
              apiKey: sensitiveKey,
              modelId: "gemini-3.8-flash",
              requestId: `req-no-retry-${upstreamStatus}`,
              fetchFn: mockFetch as any
            })
          ).rejects.toMatchObject({
            status: expectedStatus,
            code: expectedCode
          })

          expect(mockFetch).toHaveBeenCalledTimes(1)
          expect(errorSpy).toHaveBeenCalledWith(
            "Upstream Gemini API error encountered:",
            expect.objectContaining({
              attempt: 1,
              willRetry: false,
              upstreamStatus
            })
          )
        } finally {
          errorSpy.mockRestore()
        }
      }
    )
  })

  // ==========================================================================
  // 10. SSE STREAMING, FRAGMENTED PARSING & OBSERVABILITY (CHECKPOINT 3.8)
  // ==========================================================================
  describe("Checkpoint 3.8 — Gemini SSE Streaming, Reconstruction & Observability", () => {
    const sensitiveKey = "AIzaSyMockedSecretSseKey_38TEST"

    function encodeUtf8(value: string): Uint8Array {
      return Buffer.from(value, "utf-8")
    }

    function createMockSseBody(chunks: Array<string | Uint8Array>, options?: {
      hangAfterAllChunks?: boolean
      rejectAfterChunks?: Error
      onCancel?: () => void
    }) {
      let index = 0
      const releaseLock = jest.fn()
      const cancel = jest.fn(async () => {
        options?.onCancel?.()
      })
      const read = jest.fn(async () => {
        if (index < chunks.length) {
          const item = chunks[index++]
          const bytes = typeof item === "string" ? encodeUtf8(item) : item
          return { done: false, value: bytes }
        }
        if (options?.rejectAfterChunks) {
          throw options.rejectAfterChunks
        }
        if (options?.hangAfterAllChunks) {
          return await new Promise<{ done: boolean; value?: Uint8Array }>(
            () => {}
          )
        }
        return { done: true, value: undefined }
      })

      return {
        body: {
          getReader: () => ({
            read,
            cancel,
            releaseLock
          })
        },
        read,
        cancel,
        releaseLock
      }
    }

    afterEach(() => {
      jest.useRealTimers()
    })

    describe("createGeminiSseParser incremental parser", () => {
      it("reconstructs JSON fragmented across chunks, split CRLF/LF/CR endings, multi-line data fields, comments, and skips thought parts", () => {
        const parser = createGeminiSseParser(1000)
        const jsonText = JSON.stringify(validGeminiOutput)
        const jsonMid = Math.floor(jsonText.length / 2)

        const thoughtEvent = JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ thought: true, text: "hidden internal reasoning" }]
              }
            }
          ]
        })
        const firstTextEvent = JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: jsonText.slice(0, jsonMid) }]
              }
            }
          ]
        })
        const secondTextPart = jsonText.slice(jsonMid)
        const secondTextEventLines = JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: secondTextPart }]
              },
              finishReason: "STOP"
            }
          ]
        })
        const secondSplit = secondTextEventLines.indexOf(":") + 1

        // Chunk 1: SSE comment + CR only at chunk end (CRLF split across chunks)
        parser.pushText(": keepalive ping\r")
        // Chunk 2: LF completing CRLF + thought event + partial data: line
        parser.pushText(`\n\nevent: message\r\ndata: ${thoughtEvent}\r\n\r\ndata:`)
        // Chunk 3: rest of first text event + blank line (LF) + first line of multi-line data event
        parser.pushText(
          ` ${firstTextEvent}\n\nid: evt-2\rdata: ${secondTextEventLines.slice(0, secondSplit)}\n`
        )
        // Chunk 4: second data: line + [DONE] with standalone CR ending
        parser.pushText(
          `data: ${secondTextEventLines.slice(secondSplit)}\r\rdata: [DONE]`
        )

        const parsed = parser.finish(true)

        expect(parser.shouldStopEarly()).toBe(false)
        expect(parsed.isSse).toBe(true)
        expect(parsed.hasMalformedPayload).toBeUndefined()
        expect(parsed.streamError).toBeUndefined()
        expect(parsed.rawCandidateText).toBe(jsonText)
        expect(parsed.blockReason).toBe("STOP")
        expect(parsed.metrics.chunkCount).toBe(4)
        expect(parsed.metrics.eventCount).toBe(3)
        expect(parsed.metrics.thoughtPartCount).toBe(1)
        expect(parsed.metrics.textPartCount).toBe(2)
      })

      it("flushes trailing buffered EOF data without terminal blank line and treats [DONE]-only stream as empty candidate", () => {
        const trailingParser = createGeminiSseParser(1000)
        const payload = JSON.stringify({
          candidates: [{ content: { parts: [{ text: "{\"ok\":true}" }] } }]
        })
        trailingParser.pushText(`data: ${payload}`)
        const trailingResult = trailingParser.finish(true)

        expect(trailingResult.isSse).toBe(true)
        expect(trailingResult.hasMalformedPayload).toBeUndefined()
        expect(trailingResult.rawCandidateText).toBe("{\"ok\":true}")
        expect(trailingResult.metrics.eventCount).toBe(1)

        const doneOnlyParser = createGeminiSseParser(1000)
        doneOnlyParser.pushText(": heartbeat\n\ndata: [DONE]\n\n")
        const doneOnlyResult = doneOnlyParser.finish(true)

        expect(doneOnlyResult.isSse).toBe(true)
        expect(doneOnlyResult.hasMalformedPayload).toBeUndefined()
        expect(doneOnlyResult.rawCandidateText).toBe("")
        expect(doneOnlyResult.metrics.eventCount).toBe(0)
      })

      it("flags malformed/truncated SSE JSON events and unexpected non-SSE payload on event-stream", () => {
        const badJsonParser = createGeminiSseParser(1000)
        badJsonParser.pushText('data: {"candidates":[{"content":{"parts":[\n\n')
        const badJsonResult = badJsonParser.finish(true)

        expect(badJsonParser.shouldStopEarly()).toBe(true)
        expect(badJsonResult.hasMalformedPayload).toBe(true)
        expect(badJsonResult.malformedErrorType).toBe("SSE_EVENT_JSON")

        const nonSseStreamParser = createGeminiSseParser(1000)
        nonSseStreamParser.pushText("not valid sse at all")
        const nonSseStreamResult = nonSseStreamParser.finish(true)

        expect(nonSseStreamResult.hasMalformedPayload).toBe(true)
        expect(nonSseStreamResult.malformedErrorType).toBe("SSE_TRAILING_DATA")
      })
    })

    it("streams chunked SSE response via body.getReader(), reconstructs JSON across fragments, preserves model, and logs sanitized stream metrics", async () => {
      jest.useFakeTimers()
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const jsonText = JSON.stringify(validGeminiOutput)
      const splitA = Math.floor(jsonText.length * 0.35)
      const splitB = Math.floor(jsonText.length * 0.72)

      const mockStream = createMockSseBody([
        ": keepalive\r",
        `\ndata: ${JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ thought: true, text: "SECRET_THOUGHT_PLANNING" }]
              }
            }
          ]
        })}\r\n\r\ndata: ${JSON.stringify({
          candidates: [
            { content: { parts: [{ text: jsonText.slice(0, splitA) }] } }
          ]
        })}\n\n`,
        `data: ${JSON.stringify({
          candidates: [
            { content: { parts: [{ text: jsonText.slice(splitA, splitB) }] } }
          ]
        })}\n\ndata: ${JSON.stringify({
          candidates: [
            {
              content: { parts: [{ text: jsonText.slice(splitB) }] },
              finishReason: "STOP"
            }
          ]
        })}\n\n`,
        "data: [DONE]\n\n"
      ])

      const mockFetch = jest.fn().mockImplementation(
        () =>
          new Promise(resolve => {
            setTimeout(() => {
              resolve({
                ok: true,
                status: 200,
                headers: new Headers({
                  "content-type": "text/event-stream; charset=utf-8"
                }),
                body: mockStream.body
              })
            }, 250)
          })
      )

      try {
        const promise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: sensitiveKey,
          modelId: "gemini-3.5-flash-lite",
          requestId: "req-sse-success",
          fetchFn: mockFetch as any
        })

        await jest.advanceTimersByTimeAsync(250)
        const result = await promise

        expect(result).toEqual(validGeminiOutput)
        expect(mockFetch).toHaveBeenCalledTimes(1)
        expect(mockFetch.mock.calls[0][0]).toBe(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse"
        )
        expect(mockStream.releaseLock).toHaveBeenCalledTimes(1)
        expect(jest.getTimerCount()).toBe(0)

        expect(infoSpy).toHaveBeenCalledWith(
          "AdCraft Gemini copy completed:",
          expect.objectContaining({
            requestId: "req-sse-success",
            provider: "Google Gemini",
            modelId: "gemini-3.5-flash-lite",
            attempt: 1,
            maxAttempts: 3,
            upstreamStatus: 200,
            mappedStatus: 200,
            streamMode: "sse",
            headersDurationMs: expect.any(Number),
            streamDurationMs: expect.any(Number),
            firstEventDurationMs: expect.any(Number),
            durationMs: expect.any(Number),
            attemptDurationMs: expect.any(Number),
            chunkCount: 4,
            eventCount: 4,
            thoughtPartCount: 1,
            textPartCount: 3
          })
        )

        const serializedLogs = JSON.stringify(infoSpy.mock.calls)
        expect(serializedLogs).not.toContain(sensitiveKey)
        expect(serializedLogs).not.toContain(validRequest.productDescription)
        expect(serializedLogs).not.toContain(validGeminiOutput.headline)
        expect(serializedLogs).not.toContain("SECRET_THOUGHT_PLANNING")
        expect(serializedLogs).not.toContain("generativelanguage.googleapis.com")
      } finally {
        infoSpy.mockRestore()
      }
    })

    it("retries mid-stream SSE 503 error event within the single overall deadline and recovers on attempt 2 without changing models", async () => {
      jest.useFakeTimers()
      const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {})
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})

      const attempt1Stream = createMockSseBody([
        `data: ${JSON.stringify({
          error: {
            code: 503,
            status: "UNAVAILABLE",
            message:
              "This model is currently experiencing high demand over SSE."
          }
        })}\n\n`,
        "data: should-not-be-read-after-sse-error\n\n"
      ])

      const attempt2Stream = createMockSseBody([
        `data: ${JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify(validGeminiOutput) }]
              }
            }
          ]
        })}\n\n`
      ])

      const mockFetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "text/event-stream" }),
          body: attempt1Stream.body
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "text/event-stream" }),
          body: attempt2Stream.body
        })

      try {
        const promise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: sensitiveKey,
          modelId: "gemini-3.8-flash",
          requestId: "req-sse-503-recover",
          fetchFn: mockFetch as any
        })

        await jest.advanceTimersByTimeAsync(1500)
        const result = await promise

        expect(result).toEqual(validGeminiOutput)
        expect(mockFetch).toHaveBeenCalledTimes(2)
        expect(mockFetch.mock.calls[0][0]).toBe(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse"
        )
        expect(mockFetch.mock.calls[1][0]).toBe(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse"
        )
        expect(attempt1Stream.cancel).toHaveBeenCalled()
        expect(attempt1Stream.releaseLock).toHaveBeenCalledTimes(1)
        expect(attempt2Stream.releaseLock).toHaveBeenCalledTimes(1)
        expect(jest.getTimerCount()).toBe(0)

        expect(errorSpy).toHaveBeenCalledWith(
          "Upstream Gemini API error encountered:",
          expect.objectContaining({
            requestId: "req-sse-503-recover",
            modelId: "gemini-3.8-flash",
            attempt: 1,
            source: "sse_error",
            willRetry: true,
            upstreamStatus: 503,
            mappedStatus: 502,
            chunkCount: 1,
            eventCount: 1
          })
        )
        expect(infoSpy).toHaveBeenCalledWith(
          "AdCraft Gemini copy completed:",
          expect.objectContaining({
            requestId: "req-sse-503-recover",
            modelId: "gemini-3.8-flash",
            attempt: 2,
            streamMode: "sse"
          })
        )
      } finally {
        infoSpy.mockRestore()
        errorSpy.mockRestore()
      }
    })

    it.each([
      {
        upstreamCode: 429,
        upstreamStatus: "RESOURCE_EXHAUSTED",
        expectedStatus: 429,
        expectedCode: "RATE_LIMIT_EXCEEDED"
      },
      {
        upstreamCode: 404,
        upstreamStatus: "NOT_FOUND",
        expectedStatus: 404,
        expectedCode: "MODEL_NOT_AVAILABLE"
      },
      {
        upstreamCode: 400,
        upstreamStatus: "INVALID_ARGUMENT",
        expectedStatus: 400,
        expectedCode: "INVALID_REQUEST"
      }
    ])(
      "does not retry non-retryable mid-stream SSE $upstreamCode error event and preserves selected model",
      async ({ upstreamCode, upstreamStatus, expectedStatus, expectedCode }) => {
        jest.useFakeTimers()
        const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
        const stream = createMockSseBody([
          `data: ${JSON.stringify({
            error: {
              code: upstreamCode,
              status: upstreamStatus,
              message: `Error with key=${sensitiveKey} at https://generativelanguage.googleapis.com`
            }
          })}\n\n`
        ])
        const mockFetch = jest.fn().mockResolvedValue({
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "text/event-stream" }),
          body: stream.body
        })

        try {
          await expect(
            generateAdvertisingCopy({
              request: validRequest,
              apiKey: sensitiveKey,
              modelId: "gemini-2.5-flash",
              requestId: `req-sse-${upstreamCode}`,
              fetchFn: mockFetch as any
            })
          ).rejects.toMatchObject({
            status: expectedStatus,
            code: expectedCode
          })

          expect(mockFetch).toHaveBeenCalledTimes(1)
          expect(stream.cancel).toHaveBeenCalled()
          expect(stream.releaseLock).toHaveBeenCalledTimes(1)
          expect(jest.getTimerCount()).toBe(0)

          expect(errorSpy).toHaveBeenCalledWith(
            "Upstream Gemini API error encountered:",
            expect.objectContaining({
              requestId: `req-sse-${upstreamCode}`,
              modelId: "gemini-2.5-flash",
              source: "sse_error",
              willRetry: false,
              upstreamStatus: upstreamCode,
              mappedStatus: expectedStatus,
              errorCategory: expectedCode
            })
          )
          const serializedLogs = JSON.stringify(errorSpy.mock.calls)
          expect(serializedLogs).not.toContain(sensitiveKey)
          expect(serializedLogs).not.toContain("generativelanguage.googleapis.com")
        } finally {
          errorSpy.mockRestore()
        }
      }
    )

    it("rejects malformed/truncated SSE JSON with 502 MALFORMED_AI_RESPONSE and never returns partial JSON", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const truncatedStream = createMockSseBody([
        `data: ${JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: '{"headline":"Partial Headline' }]
              }
            }
          ]
        })}\n\n`,
        'data: {"candidates":[{"content":{"parts":[{"text":"truncated\n\n'
      ])
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "text/event-stream" }),
        body: truncatedStream.body
      })

      try {
        await expect(
          generateAdvertisingCopy({
            request: validRequest,
            apiKey: sensitiveKey,
            requestId: "req-sse-malformed",
            fetchFn: mockFetch as any
          })
        ).rejects.toMatchObject({
          status: 502,
          code: "MALFORMED_AI_RESPONSE"
        })

        expect(truncatedStream.cancel).toHaveBeenCalled()
        expect(truncatedStream.releaseLock).toHaveBeenCalledTimes(1)
        expect(errorSpy).toHaveBeenCalledWith(
          "Gemini returned non-JSON response:",
          expect.objectContaining({
            requestId: "req-sse-malformed",
            errorCategory: "MALFORMED_AI_RESPONSE",
            streamMode: "sse",
            malformedErrorType: "SSE_EVENT_JSON"
          })
        )
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("rejects thought-only or [DONE]-only SSE stream with 502 EMPTY_CANDIDATE", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const thoughtOnlyStream = createMockSseBody([
        `data: ${JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ thought: true, text: "thinking without answer" }]
              },
              finishReason: "MAX_TOKENS"
            }
          ]
        })}\n\n`,
        "data: [DONE]\n\n"
      ])
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "text/event-stream" }),
        body: thoughtOnlyStream.body
      })

      try {
        await expect(
          generateAdvertisingCopy({
            request: validRequest,
            apiKey: sensitiveKey,
            requestId: "req-sse-empty",
            fetchFn: mockFetch as any
          })
        ).rejects.toMatchObject({
          status: 502,
          code: "EMPTY_CANDIDATE"
        })

        expect(errorSpy).toHaveBeenCalledWith(
          "Gemini returned no content candidate:",
          expect.objectContaining({
            requestId: "req-sse-empty",
            errorCategory: "EMPTY_CANDIDATE",
            streamMode: "sse",
            thoughtPartCount: 1,
            textPartCount: 0,
            blockReason: "MAX_TOKENS"
          })
        )
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("cancels reader, cleans up timers, and logs response_body 504 TIMEOUT when SSE stream stalls mid-body", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const stallingStream = createMockSseBody(
        [
          `data: ${JSON.stringify({
            candidates: [{ content: { parts: [{ thought: true, text: "thinking..." }] } }]
          })}\n\n`
        ],
        { hangAfterAllChunks: true }
      )
      const mockFetch = jest.fn().mockImplementation(
        () =>
          new Promise(resolve => {
            setTimeout(() => {
              resolve({
                ok: true,
                status: 200,
                headers: new Headers({ "content-type": "text/event-stream" }),
                body: stallingStream.body
              })
            }, 500)
          })
      )

      try {
        const promise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: sensitiveKey,
          requestId: "req-sse-stall-timeout",
          timeoutMs: 10000,
          fetchFn: mockFetch as any
        })

        const rejectionExpectation = expect(promise).rejects.toMatchObject({
          status: 504,
          code: "TIMEOUT",
          message: "Gemini API request timed out after 10 seconds. Please try again."
        })

        await jest.advanceTimersByTimeAsync(10000)
        await rejectionExpectation

        expect(stallingStream.cancel).toHaveBeenCalled()
        expect(stallingStream.releaseLock).toHaveBeenCalledTimes(1)
        expect(jest.getTimerCount()).toBe(0)
        expect(errorSpy).toHaveBeenCalledWith(
          "AdCraft Gemini timeout:",
          expect.objectContaining({
            requestId: "req-sse-stall-timeout",
            provider: "Google Gemini",
            modelId: "gemini-2.5-flash",
            errorCategory: "TIMEOUT",
            upstreamStatus: 200,
            mappedStatus: 504,
            timeoutMs: 10000,
            phase: "response_body",
            headersDurationMs: expect.any(Number),
            streamDurationMs: expect.any(Number)
          })
        )
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("releases reader lock, cleans up timers, and maps SSE reader interruption to 502 UPSTREAM_NETWORK_ERROR", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const streamErr: any = new TypeError("Terminated")
      streamErr.cause = { code: "ECONNRESET", errno: -104, syscall: "read" }

      const brokenSseStream = createMockSseBody(
        [
          `data: ${JSON.stringify({
            candidates: [{ content: { parts: [{ text: '{"headline":"incomplete' }] } }]
          })}\n\n`
        ],
        { rejectAfterChunks: streamErr }
      )
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "text/event-stream" }),
        body: brokenSseStream.body
      })

      try {
        await expect(
          generateAdvertisingCopy({
            request: validRequest,
            apiKey: sensitiveKey,
            requestId: "req-sse-network-drop",
            fetchFn: mockFetch as any
          })
        ).rejects.toMatchObject({
          status: 502,
          code: "UPSTREAM_NETWORK_ERROR"
        })

        expect(brokenSseStream.releaseLock).toHaveBeenCalledTimes(1)
        expect(jest.getTimerCount()).toBe(0)
        expect(errorSpy).toHaveBeenCalledWith(
          "AdCraft Gemini response read failure:",
          expect.objectContaining({
            requestId: "req-sse-network-drop",
            modelId: "gemini-2.5-flash",
            errorCategory: "UPSTREAM_NETWORK_ERROR",
            upstreamStatus: 200,
            mappedStatus: 502,
            errorName: "TypeError",
            causeCode: "ECONNRESET",
            headersDurationMs: expect.any(Number),
            streamDurationMs: expect.any(Number)
          })
        )
      } finally {
        errorSpy.mockRestore()
      }
    })
  })

  // ==========================================================================
  // 11. GEMINI TIMEOUT DIAGNOSTICS & FAILURE VISIBILITY TESTS (CHECKPOINT G2)
  // ==========================================================================
  describe("Checkpoint G2 — Gemini Timeout Diagnostics & Failure Visibility", () => {
    const diagnosticKey = "AIzaSyG2SecretDiagKey_999"

    function createSimpleHangingSseBody(chunks: string[]) {
      let idx = 0
      const cancel = jest.fn(async () => {})
      const releaseLock = jest.fn()
      return {
        cancel,
        releaseLock,
        body: {
          getReader: () => ({
            read: jest.fn(async () => {
              if (idx < chunks.length) {
                return {
                  done: false,
                  value: Uint8Array.from(Buffer.from(chunks[idx++], "utf-8"))
                }
              }
              return await new Promise<any>(() => {})
            }),
            cancel,
            releaseLock
          })
        }
      }
    }

    it("attaches failurePhase 'fetch' and omits unreached header/stream timings on fetch timeout", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const mockFetch = jest.fn().mockImplementation(
        (_url: string, init: any) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener(
              "abort",
              () => reject(Object.assign(new Error("The operation was aborted"), { name: "AbortError" })),
              { once: true }
            )
          })
      )

      try {
        const promise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: diagnosticKey,
          requestId: "req-g2-fetch-timeout",
          fetchFn: mockFetch as any
        })

        let capturedErr: any
        const expectPromise = promise.catch(err => {
          capturedErr = err
        })

        await jest.advanceTimersByTimeAsync(DEFAULT_GEMINI_TIMEOUT_MS)
        await expectPromise

        expect(capturedErr).toBeInstanceOf(AdCopyGenerationError)
        expect(capturedErr.status).toBe(504)
        expect(capturedErr.code).toBe("TIMEOUT")
        expect(capturedErr.diagnostics).toEqual({
          modelId: "gemini-2.5-flash",
          timeoutMs: 45000,
          failurePhase: "fetch",
          attempt: 1,
          retryCount: 0,
          providerReason: "Timed out waiting for Gemini API response headers"
        })
        expect(capturedErr.diagnostics.headersDurationMs).toBeUndefined()
        expect(capturedErr.diagnostics.streamDurationMs).toBeUndefined()
        expect(capturedErr.diagnostics.upstreamStatus).toBeUndefined()
        expect(errorSpy).toHaveBeenCalledWith(
          "AdCraft Gemini timeout:",
          expect.objectContaining({
            requestId: "req-g2-fetch-timeout",
            modelId: "gemini-2.5-flash",
            timeoutMs: 45000,
            phase: "fetch",
            failurePhase: "fetch",
            attempt: 1
          })
        )
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("attaches failurePhase 'response_stream' with headersDurationMs and streamDurationMs on SSE stream timeout", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const hangingStream = createSimpleHangingSseBody([
        `data: ${JSON.stringify({
          candidates: [{ content: { parts: [{ thought: true, text: "thinking" }] } }]
        })}\n\n`
      ])
      const mockFetch = jest.fn().mockImplementation(
        () =>
          new Promise(resolve => {
            setTimeout(() => {
              resolve({
                ok: true,
                status: 200,
                headers: new Headers({ "content-type": "text/event-stream" }),
                body: hangingStream.body
              })
            }, 350)
          })
      )

      try {
        const promise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: diagnosticKey,
          modelId: "gemini-2.5-pro",
          requestId: "req-g2-stream-timeout",
          timeoutMs: 12000,
          fetchFn: mockFetch as any
        })

        let capturedErr: any
        const expectPromise = promise.catch(err => {
          capturedErr = err
        })

        await jest.advanceTimersByTimeAsync(12000)
        await expectPromise

        expect(capturedErr).toBeInstanceOf(AdCopyGenerationError)
        expect(capturedErr.status).toBe(504)
        expect(capturedErr.code).toBe("TIMEOUT")
        expect(capturedErr.diagnostics).toEqual({
          modelId: "gemini-2.5-pro",
          timeoutMs: 12000,
          failurePhase: "response_stream",
          attempt: 1,
          retryCount: 0,
          headersDurationMs: 350,
          streamDurationMs: 11650,
          upstreamStatus: 200,
          providerReason: "Timed out while streaming Gemini response"
        })
        expect(errorSpy).toHaveBeenCalledWith(
          "AdCraft Gemini timeout:",
          expect.objectContaining({
            requestId: "req-g2-stream-timeout",
            phase: "response_body",
            failurePhase: "response_stream",
            headersDurationMs: 350,
            streamDurationMs: 11650
          })
        )
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("attaches failurePhase 'retry' when timeout expires during retry backoff", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const randomSpy = jest.spyOn(Math, "random").mockReturnValue(1)
      let nowSpy: jest.SpyInstance | undefined

      try {
        const startedFakeNow = Date.now()
        let nowSpy: jest.SpyInstance | undefined
        const retryBackoffFetch = jest.fn().mockImplementation(
          (_url: string, init: any) =>
            new Promise((resolve, reject) => {
              const timer = setTimeout(() => {
                resolve({
                  ok: false,
                  status: 503,
                  statusText: "Service Unavailable",
                  text: async () => {
                    nowSpy = jest
                      .spyOn(Date, "now")
                      .mockReturnValueOnce(startedFakeNow + 4700)
                      .mockReturnValueOnce(startedFakeNow)
                    return JSON.stringify({
                      error: {
                        status: "UNAVAILABLE",
                        message: `Cluster busy at https://generativelanguage.googleapis.com?key=${diagnosticKey}`
                      }
                    })
                  }
                })
              }, 4700)
              init?.signal?.addEventListener?.(
                "abort",
                () => {
                  clearTimeout(timer)
                  reject(
                    Object.assign(new Error("Aborted"), { name: "AbortError" })
                  )
                },
                { once: true }
              )
            })
        )

        const backoffPromise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: diagnosticKey,
          requestId: "req-g2-retry-backoff-timeout",
          timeoutMs: 5000,
          fetchFn: retryBackoffFetch as any
        })

        let retryBackoffErr: any
        const backoffCatch = backoffPromise.catch(err => {
          retryBackoffErr = err
        })

        await jest.advanceTimersByTimeAsync(4750)
        nowSpy?.mockRestore()
        await jest.advanceTimersByTimeAsync(300)
        await backoffCatch

        expect(retryBackoffErr).toBeInstanceOf(AdCopyGenerationError)
        expect(retryBackoffErr.status).toBe(504)
        expect(retryBackoffErr.code).toBe("TIMEOUT")
        expect(retryBackoffErr.diagnostics).toMatchObject({
          modelId: "gemini-2.5-flash",
          timeoutMs: 5000,
          failurePhase: "retry",
          attempt: 1,
          retryCount: 0,
          upstreamStatus: 503,
          providerErrorCode: "UNAVAILABLE",
          headersDurationMs: expect.any(Number)
        })
        expect(retryBackoffErr.diagnostics.providerReason).toContain(
          "Timed out during retry backoff"
        )
        expect(retryBackoffErr.diagnostics.providerReason).not.toContain(
          diagnosticKey
        )
        expect(retryBackoffErr.diagnostics.providerReason).not.toContain(
          "generativelanguage.googleapis.com"
        )
      } finally {
        nowSpy?.mockRestore()
        randomSpy.mockRestore()
        errorSpy.mockRestore()
      }
    })

    it("tracks attempt and retryCount accurately when retry attempt stalls in fetch", async () => {
      jest.useFakeTimers()
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      const randomSpy = jest.spyOn(Math, "random").mockReturnValue(1)

      try {
        const attempt2StallFetch = jest
          .fn()
          .mockResolvedValueOnce({
            ok: false,
            status: 503,
            statusText: "Service Unavailable",
            text: async () =>
              JSON.stringify({
                error: { status: "UNAVAILABLE", message: "Temporary outage" }
              })
          })
          .mockImplementationOnce(
            (_url: string, init: any) =>
              new Promise((_resolve, reject) => {
                init.signal.addEventListener(
                  "abort",
                  () =>
                    reject(
                      Object.assign(new Error("Aborted"), { name: "AbortError" })
                    ),
                  { once: true }
                )
              })
          )

        const retryFetchPromise = generateAdvertisingCopy({
          request: validRequest,
          apiKey: diagnosticKey,
          requestId: "req-g2-attempt2-fetch-timeout",
          timeoutMs: 5500,
          fetchFn: attempt2StallFetch as any
        })

        let retryFetchErr: any
        const retryFetchCatch = retryFetchPromise.catch(err => {
          retryFetchErr = err
        })

        await jest.advanceTimersByTimeAsync(5500)
        await retryFetchCatch

        expect(retryFetchErr).toBeInstanceOf(AdCopyGenerationError)
        expect(retryFetchErr.code).toBe("TIMEOUT")
        expect(retryFetchErr.diagnostics).toEqual({
          modelId: "gemini-2.5-flash",
          timeoutMs: 5500,
          failurePhase: "fetch",
          attempt: 2,
          retryCount: 1,
          providerReason: "Timed out waiting for Gemini API response headers"
        })
        expect(retryFetchErr.diagnostics.headersDurationMs).toBeUndefined()
      } finally {
        randomSpy.mockRestore()
        errorSpy.mockRestore()
      }
    })

    it("attaches sanitized upstream HTTP/SSE error diagnostics and preserves failurePhase 'response_parsing'", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      try {
        // 1. Upstream HTTP 429 with leaking key, URL, and prompt text
        const http429Fetch = jest.fn().mockResolvedValue({
          ok: false,
          status: 429,
          statusText: "Too Many Requests",
          text: async () =>
            JSON.stringify({
              error: {
                status: "RESOURCE_EXHAUSTED",
                message: `Quota exceeded calling https://generativelanguage.googleapis.com?key=${diagnosticKey} for ${validRequest.productDescription}`
              }
            })
        })

        let http429Err: any
        await generateAdvertisingCopy({
          request: validRequest,
          apiKey: diagnosticKey,
          requestId: "req-g2-http-429",
          fetchFn: http429Fetch as any
        }).catch(err => {
          http429Err = err
        })

        expect(http429Err).toBeInstanceOf(AdCopyGenerationError)
        expect(http429Err.status).toBe(429)
        expect(http429Err.code).toBe("RATE_LIMIT_EXCEEDED")
        expect(http429Err.diagnostics).toMatchObject({
          modelId: "gemini-2.5-flash",
          timeoutMs: 45000,
          failurePhase: "response_headers",
          attempt: 1,
          retryCount: 0,
          upstreamStatus: 429,
          providerErrorCode: "RESOURCE_EXHAUSTED"
        })
        expect(http429Err.diagnostics.providerReason).not.toContain(diagnosticKey)
        expect(http429Err.diagnostics.providerReason).not.toContain(
          "generativelanguage.googleapis.com"
        )
        expect(http429Err.diagnostics.providerReason).not.toContain(
          validRequest.productDescription
        )

        // 2. SSE stream mid-response error event
        const sseErrChunk = Uint8Array.from(
          Buffer.from(
            `data: ${JSON.stringify({
              error: {
                code: 400,
                status: "INVALID_ARGUMENT",
                message: "Invalid request payload"
              }
            })}\n\n`,
            "utf-8"
          )
        )
        let sent = false
        const sseErrorFetch = jest.fn().mockResolvedValue({
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "text/event-stream" }),
          body: {
            getReader: () => ({
              read: jest.fn(async () => {
                if (!sent) {
                  sent = true
                  return { done: false, value: sseErrChunk }
                }
                return { done: true, value: undefined }
              }),
              cancel: jest.fn(async () => {}),
              releaseLock: jest.fn()
            })
          }
        })

        let sseErr: any
        await generateAdvertisingCopy({
          request: validRequest,
          apiKey: diagnosticKey,
          requestId: "req-g2-sse-err",
          fetchFn: sseErrorFetch as any
        }).catch(err => {
          sseErr = err
        })

        expect(sseErr).toBeInstanceOf(AdCopyGenerationError)
        expect(sseErr.diagnostics).toMatchObject({
          failurePhase: "response_stream",
          upstreamStatus: 400,
          providerErrorCode: "INVALID_ARGUMENT",
          streamDurationMs: expect.any(Number),
          headersDurationMs: expect.any(Number)
        })

        // 3. Invalid JSON / schema parse failure -> response_parsing
        const badJsonFetch = jest.fn().mockResolvedValue({
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "application/json" }),
          text: async () =>
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [{ text: "{ not-valid-json-response" }]
                  }
                }
              ]
            })
        })

        let parseErr: any
        await generateAdvertisingCopy({
          request: validRequest,
          apiKey: diagnosticKey,
          requestId: "req-g2-parse-err",
          fetchFn: badJsonFetch as any
        }).catch(err => {
          parseErr = err
        })

        expect(parseErr).toBeInstanceOf(AdCopyGenerationError)
        expect(parseErr.code).toBe("MALFORMED_AI_RESPONSE")
        expect(parseErr.diagnostics).toMatchObject({
          modelId: "gemini-2.5-flash",
          timeoutMs: 45000,
          failurePhase: "response_parsing",
          attempt: 1,
          retryCount: 0,
          upstreamStatus: 200,
          headersDurationMs: expect.any(Number),
          streamDurationMs: expect.any(Number),
          providerReason: "Gemini candidate text was not valid JSON"
        })
      } finally {
        errorSpy.mockRestore()
      }
    })
  })

  // ==========================================================================
  // 12. GEMINI KEY HYGIENE, OUTPUT BOUNDS & RESILIENCE (CHECKPOINT G4)
  // ==========================================================================
  describe("Checkpoint G4 — Gemini Key Hygiene, Output Bounds, Classification & Cleanup", () => {
    it("trims padded API keys before sending x-goog-api-key header and rejects newline control chars", async () => {
      const mockPayload = {
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify(validGeminiOutput) }]
            }
          }
        ]
      }
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(mockPayload)
      })

      await generateAdvertisingCopy({
        request: validRequest,
        apiKey: "   AIzaSyTrimmedMockKey_12345 \t ",
        fetchFn: mockFetch as any
      })

      const [, init] = mockFetch.mock.calls[0]
      expect(init.headers["x-goog-api-key"]).toBe("AIzaSyTrimmedMockKey_12345")

      await expect(
        generateAdvertisingCopy({
          request: validRequest,
          apiKey: "AIzaSyLineBreak\nKey",
          fetchFn: mockFetch as any
        })
      ).rejects.toMatchObject({
        status: 400,
        code: "INVALID_API_KEY_OR_REQUEST",
        diagnostics: expect.objectContaining({
          failurePhase: "request_preparation"
        })
      })
    })

    it("selects appropriate bounded maxOutputTokens per model and aligns concise schema prompt rules", () => {
      expect(resolveGeminiMaxOutputTokens("gemini-2.5-flash")).toBe(2048)
      expect(resolveGeminiMaxOutputTokens("gemini-2.0-flash-lite")).toBe(2048)
      expect(resolveGeminiMaxOutputTokens("gemini-2.5-pro")).toBe(4096)
      expect(resolveGeminiMaxOutputTokens("gemini-3.8-flash")).toBe(4096)
      expect(resolveGeminiMaxOutputTokens("gemini-3.5-flash-lite")).toBe(4096)

      const prompt = buildAdCopySystemInstruction()
      expect(prompt).toContain("no markdown fences")
      expect(prompt).toContain("visualDirection")
      expect(prompt).toContain("20-400 characters")
      expect(prompt).toContain("backgroundPrompt")
      expect(prompt).toContain("30-500 characters")
      expect(prompt).toContain("6-digit hex color strings")
      expect(prompt).toContain("never exceed 5")
    })

    it("includes sanitized finishReason diagnostics on malformed JSON and schema validation errors", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      try {
        // 1. Malformed truncated candidate JSON with finishReason: MAX_TOKENS
        const truncatedJsonFetch = jest.fn().mockResolvedValue({
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "application/json" }),
          text: async () =>
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [{ text: '{"headline":"Cut off mid-stream' }]
                  },
                  finishReason: "MAX_TOKENS"
                }
              ]
            })
        })

        let parseErr: any
        await generateAdvertisingCopy({
          request: validRequest,
          apiKey: "mock-g4-key",
          requestId: "req-g4-max-tokens-parse",
          fetchFn: truncatedJsonFetch as any
        }).catch(err => {
          parseErr = err
        })

        expect(parseErr).toBeInstanceOf(AdCopyGenerationError)
        expect(parseErr.code).toBe("MALFORMED_AI_RESPONSE")
        expect(parseErr.diagnostics).toMatchObject({
          failurePhase: "response_parsing",
          finishReason: "MAX_TOKENS"
        })
        expect(parseErr.diagnostics.providerReason).toContain("MAX_TOKENS")
        expect(errorSpy).toHaveBeenCalledWith(
          "AdCraft Gemini candidate JSON parse failed:",
          expect.objectContaining({
            requestId: "req-g4-max-tokens-parse",
            finishReason: "MAX_TOKENS"
          })
        )

        // 2. Schema validation failure with finishReason: SAFETY
        const schemaBadFetch = jest.fn().mockResolvedValue({
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "application/json" }),
          text: async () =>
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [{ text: JSON.stringify({ headline: "Hi" }) }]
                  },
                  finishReason: "SAFETY"
                }
              ]
            })
        })

        let schemaErr: any
        await generateAdvertisingCopy({
          request: validRequest,
          apiKey: "mock-g4-key",
          requestId: "req-g4-schema-finish-reason",
          fetchFn: schemaBadFetch as any
        }).catch(err => {
          schemaErr = err
        })

        expect(schemaErr).toBeInstanceOf(AdCopyGenerationError)
        expect(schemaErr.code).toBe("SCHEMA_VALIDATION_ERROR")
        expect(schemaErr.diagnostics).toMatchObject({
          failurePhase: "response_parsing",
          finishReason: "SAFETY"
        })
        expect(schemaErr.diagnostics.providerReason).toContain("SAFETY")
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("distinguishes HTTP 400 INVALID_REQUEST from 400 API_KEY_INVALID and 401/403 authentication errors", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
      try {
        const invalidParamFetch = jest.fn().mockResolvedValue({
          ok: false,
          status: 400,
          statusText: "Bad Request",
          text: async () =>
            JSON.stringify({
              error: {
                code: 400,
                status: "INVALID_ARGUMENT",
                message: "Unknown field in generationConfig"
              }
            })
        })

        await expect(
          generateAdvertisingCopy({
            request: validRequest,
            apiKey: "mock-g4-key",
            fetchFn: invalidParamFetch as any
          })
        ).rejects.toMatchObject({
          status: 400,
          code: "INVALID_REQUEST",
          diagnostics: expect.objectContaining({
            upstreamStatus: 400,
            providerErrorCode: "INVALID_ARGUMENT",
            failurePhase: "response_headers"
          })
        })

        const invalidAuthFetch = jest.fn().mockResolvedValue({
          ok: false,
          status: 403,
          statusText: "Forbidden",
          text: async () =>
            JSON.stringify({
              error: {
                code: 403,
                status: "PERMISSION_DENIED",
                message: "Caller lacks permission"
              }
            })
        })

        await expect(
          generateAdvertisingCopy({
            request: validRequest,
            apiKey: "mock-g4-key",
            fetchFn: invalidAuthFetch as any
          })
        ).rejects.toMatchObject({
          status: 400,
          code: "INVALID_API_KEY_OR_REQUEST",
          diagnostics: expect.objectContaining({
            upstreamStatus: 403,
            providerErrorCode: "PERMISSION_DENIED"
          })
        })
      } finally {
        errorSpy.mockRestore()
      }
    })

    it("cancels underlying response body safely in readResponseTextWithAbort on abort without unhandled rejections", async () => {
      // 1. Aborted mid-read cancels body cleanly even if cancel rejects asynchronously
      const controller1 = new AbortController()
      const cancel1 = jest.fn().mockRejectedValue(new Error("Stream already locked"))
      const stalledResponse = {
        body: { cancel: cancel1 },
        text: () => new Promise<string>(() => {})
      } as unknown as Response

      const readPromise1 = readResponseTextWithAbort(
        stalledResponse,
        controller1.signal
      )
      controller1.abort()

      await expect(readPromise1).rejects.toMatchObject({ name: "AbortError" })
      expect(cancel1).toHaveBeenCalledTimes(1)

      // 2. Pre-aborted signal calls body.cancel() and tolerates synchronous throws
      const controller2 = new AbortController()
      controller2.abort()
      const cancel2 = jest.fn(() => {
        throw new Error("Sync cancel failure")
      })
      const preAbortedResponse = {
        body: { cancel: cancel2 },
        text: jest.fn()
      } as unknown as Response

      await expect(
        readResponseTextWithAbort(preAbortedResponse, controller2.signal)
      ).rejects.toMatchObject({ name: "AbortError" })
      expect(cancel2).toHaveBeenCalledTimes(1)
    })
  })
})
