import { z } from "zod"

// Supported advertising platforms
export const AD_PLATFORMS = [
  "instagram",
  "facebook",
  "google",
  "linkedin",
  "twitter",
  "tiktok"
] as const

export type AdPlatform = (typeof AD_PLATFORMS)[number]

// Supported advertising tones
export const AD_TONES = [
  "professional",
  "urgent",
  "casual",
  "luxurious",
  "playful",
  "inspirational"
] as const

export type AdTone = (typeof AD_TONES)[number]

// Supported creative formats and their default standard resolutions
export const AD_FORMATS = {
  square: {
    name: "square",
    label: "Square (1:1)",
    width: 1080,
    height: 1080,
    aspectRatio: "1:1",
    recommendedFor: ["instagram", "facebook", "linkedin"]
  },
  portrait: {
    name: "portrait",
    label: "Portrait (4:5)",
    width: 1080,
    height: 1350,
    aspectRatio: "4:5",
    recommendedFor: ["instagram", "facebook"]
  },
  story: {
    name: "story",
    label: "Story / Reel (9:16)",
    width: 1080,
    height: 1920,
    aspectRatio: "9:16",
    recommendedFor: ["instagram", "tiktok", "facebook"]
  },
  landscape: {
    name: "landscape",
    label: "Landscape Banner (1.91:1)",
    width: 1200,
    height: 628,
    aspectRatio: "1.91:1",
    recommendedFor: ["facebook", "google", "twitter", "linkedin"]
  }
} as const

export type AdFormatName = keyof typeof AD_FORMATS

// Default and supported Copy Generation Providers (Cloudflare primary, Gemini backup, optional template fallback)
export const SUPPORTED_COPY_PROVIDERS = [
  "cloudflare",
  "gemini",
  "template"
] as const

export type CopyProvider = (typeof SUPPORTED_COPY_PROVIDERS)[number]

export const DEFAULT_COPY_PROVIDER: CopyProvider = "cloudflare"

// Verified Cloudflare Workers AI Text Generation Models (supporting JSON Mode)
export const SUPPORTED_CLOUDFLARE_COPY_MODELS = [
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "@cf/meta/llama-3.1-8b-instruct-fp8"
] as const

export type SupportedCloudflareCopyModel =
  (typeof SUPPORTED_CLOUDFLARE_COPY_MODELS)[number]

export const DEFAULT_CLOUDFLARE_COPY_MODEL: SupportedCloudflareCopyModel =
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast"

export interface CloudflareCopyModelOption {
  id: SupportedCloudflareCopyModel
  label: string
  description: string
}

export const CLOUDFLARE_COPY_MODEL_OPTIONS: readonly CloudflareCopyModelOption[] = [
  {
    id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    label: "Llama 3.3 70B Instruct Fast",
    description:
      "Primary Cloudflare Workers AI model (FP8 fast, 24k context, JSON schema mode)"
  },
  {
    id: "@cf/meta/llama-3.1-8b-instruct-fp8",
    label: "Llama 3.1 8B Instruct FP8",
    description:
      "Lightweight Cloudflare Workers AI model (32k context, JSON schema mode)"
  }
] as const

// Deterministic non-AI template model identifier
export const TEMPLATE_COPY_MODEL = "adcraft-deterministic-template-v1" as const
export type SupportedTemplateCopyModel = typeof TEMPLATE_COPY_MODEL

// Default and supported Gemini LLM Models for AdCraft Copy Generation (Backup / Alternative)
export const SUPPORTED_GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-2.5-pro",
  "gemini-2.0-flash-lite"
] as const

export type SupportedGeminiModel = (typeof SUPPORTED_GEMINI_MODELS)[number]

export const DEFAULT_GEMINI_MODEL: SupportedGeminiModel = "gemini-2.5-flash"

export const SUPPORTED_COPY_MODELS = [
  ...SUPPORTED_CLOUDFLARE_COPY_MODELS,
  ...SUPPORTED_GEMINI_MODELS,
  TEMPLATE_COPY_MODEL
] as const

export type SupportedCopyModel = (typeof SUPPORTED_COPY_MODELS)[number]

export interface GeminiCopyModelOption {
  id: SupportedGeminiModel
  label: string
  description: string
}

export const GEMINI_COPY_MODEL_OPTIONS: readonly GeminiCopyModelOption[] = [
  {
    id: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    description: "Default backup Gemini Flash model for low-latency ad copy"
  },
  {
    id: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    description: "Balanced Gemini 3 Flash model (low reasoning mode)"
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite",
    description: "Fast lightweight Gemini 3 model for structured JSON copy"
  },
  {
    id: "gemini-2.5-pro",
    label: "Gemini 2.5 Pro",
    description: "Higher-capability 2.5 model for complex creative direction"
  },
  {
    id: "gemini-2.0-flash-lite",
    label: "Gemini 2.0 Flash-Lite",
    description: "Compact Gemini 2.0 Flash-Lite alternative"
  }
] as const

export function isSupportedCloudflareCopyModel(
  value: unknown
): value is SupportedCloudflareCopyModel {
  return (
    typeof value === "string" &&
    (SUPPORTED_CLOUDFLARE_COPY_MODELS as readonly string[]).includes(value)
  )
}

export function isSupportedGeminiModel(
  value: unknown
): value is SupportedGeminiModel {
  return (
    typeof value === "string" &&
    (SUPPORTED_GEMINI_MODELS as readonly string[]).includes(value)
  )
}

export function isSupportedCopyModel(
  value: unknown
): value is SupportedCopyModel {
  return (
    typeof value === "string" &&
    (SUPPORTED_COPY_MODELS as readonly string[]).includes(value)
  )
}

export function isSupportedCopyProvider(
  value: unknown
): value is CopyProvider {
  return (
    typeof value === "string" &&
    (SUPPORTED_COPY_PROVIDERS as readonly string[]).includes(value)
  )
}

export function getCopyProviderForModel(model?: string): CopyProvider {
  if (isSupportedGeminiModel(model)) {
    return "gemini"
  }
  if (model === TEMPLATE_COPY_MODEL) {
    return "template"
  }
  return "cloudflare"
}

export function getDefaultCopyModelForProvider(
  provider: CopyProvider
): SupportedCopyModel {
  if (provider === "gemini") {
    return resolveDefaultGeminiModel()
  }
  if (provider === "template") {
    return TEMPLATE_COPY_MODEL
  }
  return resolveDefaultCloudflareCopyModel()
}

/**
 * Resolves the default copy-generation provider (Cloudflare primary unless
 * explicitly overridden to gemini via ADCRAFT_COPY_PROVIDER).
 */
export function resolveDefaultCopyProvider(
  overrideProvider?: unknown
): CopyProvider {
  const raw =
    overrideProvider !== undefined
      ? overrideProvider
      : typeof process !== "undefined"
        ? process.env?.ADCRAFT_COPY_PROVIDER
        : undefined

  if (typeof raw !== "string") {
    return DEFAULT_COPY_PROVIDER
  }

  const trimmed = raw.trim().toLowerCase()
  return trimmed === "cloudflare" || trimmed === "gemini"
    ? trimmed
    : DEFAULT_COPY_PROVIDER
}

/**
 * Resolves the default Cloudflare Workers AI text model from ADCRAFT_CLOUDFLARE_COPY_MODEL,
 * falling back safely to DEFAULT_CLOUDFLARE_COPY_MODEL if unset, empty, or invalid.
 */
export function resolveDefaultCloudflareCopyModel(
  overrideModel?: unknown
): SupportedCloudflareCopyModel {
  const raw =
    overrideModel !== undefined
      ? overrideModel
      : typeof process !== "undefined"
        ? process.env?.ADCRAFT_CLOUDFLARE_COPY_MODEL
        : undefined

  if (typeof raw !== "string") {
    return DEFAULT_CLOUDFLARE_COPY_MODEL
  }

  const trimmed = raw.trim()
  return isSupportedCloudflareCopyModel(trimmed)
    ? trimmed
    : DEFAULT_CLOUDFLARE_COPY_MODEL
}

/**
 * Resolves the server-configured default Gemini model from ADCRAFT_GEMINI_MODEL,
 * falling back safely to DEFAULT_GEMINI_MODEL if unset, empty, or invalid.
 */
export function resolveDefaultGeminiModel(
  overrideModel?: unknown
): SupportedGeminiModel {
  const raw =
    overrideModel !== undefined
      ? overrideModel
      : typeof process !== "undefined"
        ? process.env?.ADCRAFT_GEMINI_MODEL
        : undefined

  if (typeof raw !== "string") {
    return DEFAULT_GEMINI_MODEL
  }

  const trimmed = raw.trim()
  return isSupportedGeminiModel(trimmed) ? trimmed : DEFAULT_GEMINI_MODEL
}

/**
 * Resolves the active default copy model for a provider (defaults to Cloudflare primary).
 */
export function resolveDefaultCopyModel(
  provider: CopyProvider = resolveDefaultCopyProvider(),
  overrideModel?: unknown
): SupportedCopyModel {
  if (provider === "gemini") {
    return resolveDefaultGeminiModel(overrideModel)
  }
  if (provider === "template") {
    return TEMPLATE_COPY_MODEL
  }
  return resolveDefaultCloudflareCopyModel(overrideModel)
}

// ============================================================================
// 1. REQUEST SCHEMA (Validated Input Contract)
// ============================================================================
export const AdGenerationRequestSchema = z
  .object({
    provider: z
      .enum(SUPPORTED_COPY_PROVIDERS, {
        errorMap: () => ({
          message: `Provider must be one of: ${SUPPORTED_COPY_PROVIDERS.join(", ")}`
        })
      })
      .optional(),

    productName: z
      .string({ required_error: "Product name is required" })
      .trim()
      .min(1, "Product name cannot be empty")
      .max(120, "Product name cannot exceed 120 characters"),

    productDescription: z
      .string({ required_error: "Product description is required" })
      .trim()
      .min(5, "Product description must be at least 5 characters")
      .max(2000, "Product description cannot exceed 2000 characters"),

    targetAudience: z
      .string()
      .trim()
      .max(300, "Target audience cannot exceed 300 characters")
      .optional(),

    productFeatures: z
      .array(z.string().trim().max(200, "Feature item cannot exceed 200 characters"))
      .max(10, "Maximum of 10 feature bullet points allowed")
      .optional(),

    price: z
      .string()
      .trim()
      .max(50, "Price text cannot exceed 50 characters")
      .optional(),

    offer: z
      .string()
      .trim()
      .max(100, "Offer text cannot exceed 100 characters")
      .optional(),

    campaignObjective: z
      .string()
      .trim()
      .max(80, "Campaign objective cannot exceed 80 characters")
      .optional(),

    platform: z
      .enum(AD_PLATFORMS, {
        errorMap: () => ({
          message: `Platform must be one of: ${AD_PLATFORMS.join(", ")}`
        })
      })
      .default("instagram"),

    tone: z
      .enum(AD_TONES, {
        errorMap: () => ({
          message: `Tone must be one of: ${AD_TONES.join(", ")}`
        })
      })
      .default("professional"),

    callToAction: z
      .string()
      .trim()
      .max(60, "Call to action cannot exceed 60 characters")
      .optional(),

    brandName: z
      .string()
      .trim()
      .max(100, "Brand name cannot exceed 100 characters")
      .optional(),

    brandColors: z
      .array(
        z
          .string()
          .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Colors must be valid hex codes (e.g. #FF0000)")
      )
      .max(5, "Maximum of 5 brand colors allowed")
      .optional(),

    format: z
      .enum(["square", "portrait", "story", "landscape"] as const, {
        errorMap: () => ({
          message: "Format must be one of: square, portrait, story, landscape"
        })
      })
      .default("square"),

    model: z
      .enum(SUPPORTED_COPY_MODELS, {
        errorMap: () => ({
          message: `Model must be one of: ${SUPPORTED_COPY_MODELS.join(", ")}`
        })
      })
      .optional(),

    workspaceId: z.string().uuid("Invalid workspace ID format").optional()
  })
  .superRefine((data, ctx) => {
    const resolvedProvider: CopyProvider =
      data.provider ??
      (data.model ? getCopyProviderForModel(data.model) : DEFAULT_COPY_PROVIDER)

    if (data.model && getCopyProviderForModel(data.model) !== resolvedProvider) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["model"],
        message: `Model '${data.model}' is not supported by provider '${resolvedProvider}'`
      })
    }
  })

export type AdGenerationRequest = z.infer<typeof AdGenerationRequestSchema>

// ============================================================================
// 2. STRUCTURED GEMINI OUTPUT SCHEMA (Validated AI Copy Contract)
// ============================================================================
export const GeneratedAdCopySchema = z.object({
  headline: z
    .string()
    .trim()
    .min(3, "Headline too short")
    .max(150, "Headline too long"),

  primaryText: z
    .string()
    .trim()
    .min(10, "Primary text too short")
    .max(600, "Primary text too long"),

  description: z
    .string()
    .trim()
    .min(5, "Description too short")
    .max(350, "Description too long"),

  callToAction: z
    .string()
    .trim()
    .min(2, "Call to action too short")
    .max(60, "Call to action too long"),

  visualDirection: z
    .string()
    .trim()
    .min(10, "Visual direction description too short")
    .max(600, "Visual direction description too long"),

  backgroundPrompt: z
    .string()
    .trim()
    .min(10, "Background visual prompt too short")
    .max(700, "Background visual prompt too long"),

  suggestedLayout: z.object({
    textPlacement: z.enum(["top", "bottom", "left", "right", "center"]),
    productPlacement: z.enum(["center", "right", "bottom", "floating"]),
    colorPaletteSuggestion: z
      .array(
        z
          .string()
          .regex(
            /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/,
            "Color palette suggestion must be a valid hex code (e.g. #FF0000)"
          )
      )
      .max(8, "Maximum of 8 color palette suggestions allowed")
      .optional()
  }),

  headlineAlternatives: z.array(z.string().trim()).max(5).optional(),

  copyAlternatives: z.array(z.string().trim()).max(5).optional()
})

export type GeneratedAdCopy = z.infer<typeof GeneratedAdCopySchema>

// ============================================================================
// 3. API RESPONSE SCHEMA (Standardized HTTP Contract)
// ============================================================================
export const AdCopyResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    copy: GeneratedAdCopySchema,
    platform: z.enum(AD_PLATFORMS),
    format: z.object({
      name: z.string(),
      label: z.string(),
      width: z.number(),
      height: z.number(),
      aspectRatio: z.string()
    }),
    metadata: z.object({
      provider: z.enum(SUPPORTED_COPY_PROVIDERS).optional(),
      model: z.string(),
      source: z.enum(["ai", "template"]).optional(),
      generatedAt: z.string(),
      productName: z.string(),
      brandName: z.string().optional()
    })
  })
})

export type AdCopyResponse = z.infer<typeof AdCopyResponseSchema>

// ============================================================================
// PHASE A2 / CHECKPOINT 1: MULTI-PROVIDER VISUAL GENERATION CONTRACTS
// ============================================================================

export const SUPPORTED_VISUAL_PROVIDERS = ["stability", "cloudflare"] as const

export type VisualProvider = (typeof SUPPORTED_VISUAL_PROVIDERS)[number]

// Supported Stability AI Visual Models
export const SUPPORTED_STABILITY_MODELS = [
  "stability-image-ultra",
  "stability-image-core",
  "stability-video"
] as const

export type SupportedStabilityModel = (typeof SUPPORTED_STABILITY_MODELS)[number]

// Supported Cloudflare Workers AI Visual Models
export const SUPPORTED_CLOUDFLARE_MODELS = [
  "@cf/black-forest-labs/flux-2-klein-9b"
] as const

export type SupportedCloudflareModel = (typeof SUPPORTED_CLOUDFLARE_MODELS)[number]

export const SUPPORTED_VISUAL_MODELS = [
  ...SUPPORTED_STABILITY_MODELS,
  ...SUPPORTED_CLOUDFLARE_MODELS
] as const

export type SupportedVisualModel = (typeof SUPPORTED_VISUAL_MODELS)[number]

export interface VisualModelCapability {
  provider: VisualProvider
  modelId: SupportedVisualModel
  displayName: string
  shortName: string
  description: string
  supportsNegativePrompt: boolean
  supportsSeed: boolean
  supportsAdjustableSteps: boolean
  fixedSteps?: number
  supportsReferenceImages: boolean
  aspectControl: "aspect_ratio" | "dimensions"
  limitationsNote?: string
}

export const VISUAL_MODEL_CAPABILITIES: Record<
  SupportedVisualModel,
  VisualModelCapability
> = {
  "stability-image-ultra": {
    provider: "stability",
    modelId: "stability-image-ultra",
    displayName: "Stability Image Ultra",
    shortName: "Stability Ultra",
    description: "Highest commercial detail, lighting realism & coherence",
    supportsNegativePrompt: true,
    supportsSeed: true,
    supportsAdjustableSteps: false,
    supportsReferenceImages: false,
    aspectControl: "aspect_ratio"
  },
  "stability-image-core": {
    provider: "stability",
    modelId: "stability-image-core",
    displayName: "Stability Image Core",
    shortName: "Stability Core",
    description: "Faster turnaround & lower credit usage",
    supportsNegativePrompt: true,
    supportsSeed: true,
    supportsAdjustableSteps: false,
    supportsReferenceImages: false,
    aspectControl: "aspect_ratio"
  },
  "stability-video": {
    provider: "stability",
    modelId: "stability-video",
    displayName: "Stability Image Ultra",
    shortName: "Stability Ultra",
    description: "Legacy alias mapped to Stability Image Ultra",
    supportsNegativePrompt: true,
    supportsSeed: true,
    supportsAdjustableSteps: false,
    supportsReferenceImages: false,
    aspectControl: "aspect_ratio"
  },
  "@cf/black-forest-labs/flux-2-klein-9b": {
    provider: "cloudflare",
    modelId: "@cf/black-forest-labs/flux-2-klein-9b",
    displayName: "FLUX.2 [klein] 9B",
    shortName: "FLUX.2 Klein 9B",
    description: "Fast 4-step distilled commercial backdrop model on Workers AI",
    supportsNegativePrompt: false,
    supportsSeed: false,
    supportsAdjustableSteps: false,
    fixedSteps: 4,
    supportsReferenceImages: false,
    aspectControl: "dimensions",
    limitationsNote:
      "Fixed 4-step distilled inference (<= 1 MP dimensions). Native negative_prompt, seed, adjustable steps, and reference images are not enabled for this model."
  }
}

export function getVisualProviderForModel(model?: string): VisualProvider {
  if (
    model &&
    (SUPPORTED_CLOUDFLARE_MODELS as readonly string[]).includes(model)
  ) {
    return "cloudflare"
  }
  return "stability"
}

export function getDefaultModelForProvider(
  provider: VisualProvider
): SupportedVisualModel {
  return provider === "cloudflare"
    ? "@cf/black-forest-labs/flux-2-klein-9b"
    : "stability-image-ultra"
}

// Map of AdCraft Format to Stability AI Aspect Ratio
export const AD_FORMAT_STABILITY_MAP: Record<AdFormatName, string> = {
  square: "1:1",
  portrait: "4:5",
  story: "9:16",
  landscape: "16:9" // Closest supported Stability aspect ratio to 1.91:1 banner
}

// Documented & cost-conscious Cloudflare FLUX.2 [klein] 9B dimension limits
// Dimensions must stay multiples of 16, within [256..1920], and <= 1 MP (1,048,576 px)
// to avoid multi-MP Neuron surcharges while preserving each AdCraft format's aspect ratio.
export const CLOUDFLARE_FLUX_MIN_DIMENSION = 256
export const CLOUDFLARE_FLUX_MAX_DIMENSION = 1920
export const CLOUDFLARE_FLUX_DIMENSION_STEP = 16
export const CLOUDFLARE_FLUX_MAX_PIXELS = 1024 * 1024

export const AD_FORMAT_CLOUDFLARE_FLUX_MAP: Record<
  AdFormatName,
  { width: number; height: number; aspectRatio: string }
> = {
  square: { width: 1024, height: 1024, aspectRatio: "1:1" }, // 1,048,576 px (1.00 MP)
  portrait: { width: 896, height: 1120, aspectRatio: "4:5" }, // 1,003,520 px (0.96 MP)
  story: { width: 768, height: 1344, aspectRatio: "9:16" }, // 1,032,192 px (0.98 MP; closest x64 9:16 cover fit)
  landscape: { width: 1344, height: 704, aspectRatio: "1.91:1" } // 946,176 px (0.90 MP; 1.909:1 banner fit)
}

// ============================================================================
// 4. VISUAL GENERATION REQUEST SCHEMA (Multi-Provider Validated Input Contract)
// ============================================================================
export const AdVisualGenerationRequestSchema = z
  .object({
    provider: z
      .enum(SUPPORTED_VISUAL_PROVIDERS, {
        errorMap: () => ({
          message: `Provider must be one of: ${SUPPORTED_VISUAL_PROVIDERS.join(", ")}`
        })
      })
      .optional(),

    backgroundPrompt: z
      .string({ required_error: "Background prompt is required" })
      .trim()
      .min(5, "Background prompt must be at least 5 characters")
      .max(1000, "Background prompt cannot exceed 1000 characters"),

    format: z
      .enum(["square", "portrait", "story", "landscape"] as const, {
        errorMap: () => ({
          message: "Format must be one of: square, portrait, story, landscape"
        })
      })
      .default("square"),

    model: z
      .enum(SUPPORTED_VISUAL_MODELS, {
        errorMap: () => ({
          message: `Model must be one of: ${SUPPORTED_VISUAL_MODELS.join(", ")}`
        })
      })
      .optional(),

    negativePrompt: z
      .string()
      .trim()
      .max(500, "Negative prompt cannot exceed 500 characters")
      .optional(),

    seed: z
      .number()
      .int("Seed must be an integer")
      .min(0, "Seed must be at least 0")
      .max(4294967295, "Seed cannot exceed 4294967295")
      .optional(),

    workspaceId: z.string().uuid("Invalid workspace ID format").optional()
  })
  .superRefine((data, ctx) => {
    const resolvedProvider: VisualProvider =
      data.provider ?? getVisualProviderForModel(data.model)

    if (data.model) {
      const capability = VISUAL_MODEL_CAPABILITIES[data.model]
      if (capability.provider !== resolvedProvider) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["model"],
          message: `Model '${data.model}' is not supported by provider '${resolvedProvider}'`
        })
        return
      }

      if (!capability.supportsNegativePrompt && data.negativePrompt) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["negativePrompt"],
          message: `Negative prompt is not supported by ${capability.displayName}`
        })
      }

      if (!capability.supportsSeed && typeof data.seed === "number") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["seed"],
          message: `Seed parameter is not supported by ${capability.displayName}`
        })
      }
    } else if (resolvedProvider === "cloudflare") {
      if (data.negativePrompt) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["negativePrompt"],
          message: "Negative prompt is not supported by Cloudflare Workers AI FLUX.2 [klein] 9B"
        })
      }
      if (typeof data.seed === "number") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["seed"],
          message: "Seed parameter is not supported by Cloudflare Workers AI FLUX.2 [klein] 9B"
        })
      }
    }
  })

export type AdVisualGenerationRequest = z.infer<typeof AdVisualGenerationRequestSchema>

// ============================================================================
// 5. STRUCTURED VISUAL OUTPUT SCHEMA (Validated AI Image Result Contract)
// ============================================================================
export const GeneratedAdVisualSchema = z.object({
  base64: z.string().min(1, "Base64 image string cannot be empty"),
  dataUrl: z
    .string()
    .regex(/^data:image\/(webp|png|jpeg);base64,/, "Must be a valid base64 image data URL"),
  format: z.enum(["webp", "png", "jpeg"]).default("webp"),
  aspectRatio: z.string(),
  finishReason: z.string(),
  seed: z.number().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional()
})

export type GeneratedAdVisual = z.infer<typeof GeneratedAdVisualSchema>

// ============================================================================
// 6. VISUAL API RESPONSE SCHEMA (Standardized Multi-Provider HTTP Contract)
// ============================================================================
export const AdVisualResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    image: GeneratedAdVisualSchema,
    format: z.object({
      name: z.string(),
      label: z.string(),
      width: z.number(),
      height: z.number(),
      aspectRatio: z.string(),
      stabilityAspectRatio: z.string(),
      generatedWidth: z.number().optional(),
      generatedHeight: z.number().optional()
    }),
    metadata: z.object({
      provider: z.enum(SUPPORTED_VISUAL_PROVIDERS).optional(),
      model: z.string(),
      generatedAt: z.string(),
      promptLength: z.number()
    })
  })
})

export type AdVisualResponse = z.infer<typeof AdVisualResponseSchema>

// ============================================================================
// PHASE A3: ADVERTISEMENT COMPOSITION ENGINE CONTRACTS
// ============================================================================

export class AdCompositionError extends Error {
  code: string

  constructor(message: string, code = "COMPOSITION_FAILED") {
    super(message)
    this.name = "AdCompositionError"
    this.code = code
  }
}

export class AdLayoutError extends Error {
  code: string

  constructor(message: string, code = "LAYOUT_CALCULATION_FAILED") {
    super(message)
    this.name = "AdLayoutError"
    this.code = code
  }
}

// Validated Image Source (Data URLs or Blob URLs only; no arbitrary external endpoints)
export const AdImageSourceSchema = z
  .string({ required_error: "Image source is required" })
  .trim()
  .refine(
    val => val.startsWith("data:image/") || val.startsWith("blob:"),
    {
      message: "Image source must be a valid data URL (data:image/...) or blob URL (blob:...)"
    }
  )

export const PRODUCT_TREATMENT_OPTIONS = [
  "none",
  "spotlight",
  "pedestal-shadow",
  "framed-card"
] as const

export type ProductTreatment = (typeof PRODUCT_TREATMENT_OPTIONS)[number]

export const PRODUCT_LAYER_OPTIONS = ["above-scrim", "below-scrim"] as const

export type ProductLayerOrder = (typeof PRODUCT_LAYER_OPTIONS)[number]

export const PRODUCT_ALIGN_OPTIONS = ["left", "center", "right"] as const

export type ProductHorizontalAlign = (typeof PRODUCT_ALIGN_OPTIONS)[number]

// Validated Styling Configuration
export const AdCompositionStylingSchema = z.object({
  textPlacement: z
    .enum(["top", "bottom", "left", "right", "center"] as const)
    .default("bottom"),
  productPlacement: z
    .enum(["center", "right", "bottom", "floating"] as const)
    .default("center"),
  productAlign: z.enum(PRODUCT_ALIGN_OPTIONS).optional(),
  productOffsetX: z.number().min(-100).max(100).optional(),
  productOffsetY: z.number().min(-100).max(100).optional(),
  textAlign: z.enum(["left", "center", "right"] as const).optional(),
  productScale: z.number().min(0.5).max(1.25).optional(),
  productOpacity: z.number().min(0.2).max(1).optional(),
  productLayer: z.enum(PRODUCT_LAYER_OPTIONS).optional(),
  productShadowEnabled: z.boolean().optional(),
  productShadowIntensity: z.number().min(0).max(1).optional(),
  productShadowBlur: z.number().min(0).max(80).optional(),
  productShadowOffsetX: z.number().min(-40).max(40).optional(),
  productShadowOffsetY: z.number().min(-20).max(60).optional(),
  productTreatment: z.enum(PRODUCT_TREATMENT_OPTIONS).optional(),
  fontScale: z.number().min(0.8).max(1.25).optional(),
  spacing: z.enum(["compact", "normal", "relaxed"] as const).optional(),
  primaryColor: z
    .string()
    .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "primaryColor must be a valid hex code (e.g. #000000)")
    .default("#000000"),
  accentColor: z
    .string()
    .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "accentColor must be a valid hex code (e.g. #FF4500)")
    .default("#FF4500"),
  textColor: z.enum(["light", "dark"] as const).default("light"),
  customTextColor: z
    .string()
    .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "customTextColor must be a valid hex code")
    .optional(),
  ctaTextColor: z
    .string()
    .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "ctaTextColor must be a valid hex code")
    .optional(),
  overlayOpacity: z.number().min(0).max(0.95).optional(),
  backgroundColor: z
    .string()
    .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "backgroundColor must be a valid hex code")
    .optional(),
  useSolidBackground: z.boolean().optional(),
  showProduct: z.boolean().optional(),
  showLogo: z.boolean().optional(),
  showBadge: z.boolean().optional(),
  showDescription: z.boolean().optional()
})

export type AdCompositionStyling = z.infer<typeof AdCompositionStylingSchema>

// ============================================================================
// 7. COMPOSITION INPUT SCHEMA (Validated Parameters for Composition Engine)
// ============================================================================
export const AdCompositionInputSchema = z.object({
  format: z
    .enum(["square", "portrait", "story", "landscape"] as const, {
      errorMap: () => ({
        message: "Format must be one of: square, portrait, story, landscape"
      })
    })
    .default("square"),

  backgroundImage: AdImageSourceSchema,

  productImage: AdImageSourceSchema.optional(),

  logoImage: AdImageSourceSchema.optional(),

  headline: z
    .string({ required_error: "Headline is required" })
    .trim()
    .min(1, "Headline cannot be empty")
    .max(150, "Headline too long"),

  primaryText: z
    .string({ required_error: "Primary text is required" })
    .trim()
    .min(1, "Primary text cannot be empty")
    .max(600, "Primary text too long"),

  description: z.string().trim().max(350).optional(),

  callToAction: z
    .string({ required_error: "Call to action is required" })
    .trim()
    .min(1, "Call to action cannot be empty")
    .max(60, "Call to action too long"),

  productName: z.string().trim().max(120).optional(),

  brandName: z.string().trim().max(100).optional(),

  price: z.string().trim().max(50).optional(),

  offer: z.string().trim().max(100).optional(),

  badgeText: z.string().trim().max(120).optional(),

  styling: AdCompositionStylingSchema.default({
    textPlacement: "bottom",
    productPlacement: "center",
    primaryColor: "#000000",
    accentColor: "#FF4500",
    textColor: "light"
  }),

  outputFormat: z.enum(["png", "webp", "jpeg"] as const).default("png"),
  quality: z.number().min(0.1).max(1.0).default(0.92)
})

export type AdCompositionInput = z.infer<typeof AdCompositionInputSchema>

// ============================================================================
// 8. LAYOUT CALCULATION & BOUNDING BOX TYPES (Pure Geometry for Renderer)
// ============================================================================
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface AdSafeMargins {
  top: number
  right: number
  bottom: number
  left: number
}

export interface TextRegionLayout extends Rect {
  fontSize: number
  lineHeight: number
  maxLines: number
  align: "left" | "center" | "right"
  color: string
}

export interface AdLayoutBoundingBoxes {
  canvas: { width: number; height: number }
  safeMargins: AdSafeMargins
  background: {
    sourceWidth: number
    sourceHeight: number
    destX: number
    destY: number
    destWidth: number
    destHeight: number
    fillColor?: string
    useSolidBackground?: boolean
  }
  scrim?: {
    x: number
    y: number
    width: number
    height: number
    direction:
      | "top-to-bottom"
      | "bottom-to-top"
      | "left-to-right"
      | "right-to-left"
      | "radial"
    color?: string
    opacity?: number
  }
  product: Rect & {
    aspectRatio: number
    visible?: boolean
    opacity?: number
    layer?: ProductLayerOrder
    treatment?: ProductTreatment
    bounds?: Rect
    shadow?: {
      enabled: boolean
      intensity: number
      blur: number
      offsetX: number
      offsetY: number
    }
  }
  logo?: Rect & {
    aspectRatio: number
  }
  headline: TextRegionLayout
  primaryText: TextRegionLayout
  description?: TextRegionLayout
  badge?: Rect & {
    text: string
    fontSize: number
    backgroundColor: string
    textColor: string
    borderRadius: number
  }
  ctaButton: Rect & {
    text: string
    fontSize: number
    backgroundColor: string
    textColor: string
    borderRadius: number
  }
}

export interface AdComputedLayout {
  format: AdFormatName
  dimensions: { width: number; height: number }
  safeMargins: AdSafeMargins
  elements: AdLayoutBoundingBoxes
  layerOrder: Array<
    | "background"
    | "scrim"
    | "product"
    | "logo"
    | "headline"
    | "primaryText"
    | "description"
    | "badge"
    | "ctaButton"
  >
}

// ============================================================================
// 9. COMPOSITION OUTPUT CONTRACT
// ============================================================================
export interface AdCompositionOutput {
  blob: Blob
  dimensions: { width: number; height: number }
  format: AdFormatName
  mimeType: string
  renderedAt: string
}

// ============================================================================
// 10. MULTIPLE AD VARIATIONS CONTRACT (CHECKPOINT 4.2)
// ============================================================================
export const AD_VARIATION_PRESET_KEYS = [
  "minimal",
  "bold",
  "promotional",
  "editorial"
] as const

export type AdVariationPresetKey =
  | (typeof AD_VARIATION_PRESET_KEYS)[number]
  | "custom"

export const MAX_AD_VARIATIONS = 8

export interface AdVariationSnapshot {
  headline: string
  primaryText: string
  description: string
  callToAction: string
  badgeText: string
  badgeCustomized?: boolean
  styling: AdCompositionStyling
}

export interface AdVariationExportMeta {
  format: "png" | "jpeg" | "webp"
  mimeType: string
  dimensions: { width: number; height: number }
  byteSize: number
  fileName: string
  exportedAt: string
}

export interface AdVariation {
  id: string
  name: string
  preset: AdVariationPresetKey
  headline: string
  primaryText: string
  description: string
  callToAction: string
  badgeText: string
  badgeCustomized?: boolean
  styling: AdCompositionStyling
  backgroundId?: string | null
  initialSnapshot: AdVariationSnapshot
  lastExportResult?: AdVariationExportMeta | null
}
