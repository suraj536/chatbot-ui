import {
  useState,
  useCallback,
  useRef,
  useEffect,
  useMemo,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction
} from "react"
import {
  AD_FORMATS,
  AD_PLATFORMS,
  AD_TONES,
  AdCompositionInput,
  AdCompositionStyling,
  AdFormatName,
  AdPlatform,
  AdTone,
  AdVariation,
  AdVariationPresetKey,
  CopyProvider,
  DEFAULT_COPY_PROVIDER,
  GeneratedAdCopy,
  GeneratedAdVisual,
  MAX_AD_VARIATIONS,
  SUPPORTED_VISUAL_MODELS,
  SUPPORTED_VISUAL_PROVIDERS,
  SupportedCopyModel,
  SupportedGeminiModel,
  SupportedStabilityModel,
  SupportedVisualModel,
  VISUAL_MODEL_CAPABILITIES,
  VisualProvider,
  getCopyProviderForModel,
  getDefaultCopyModelForProvider,
  getDefaultModelForProvider,
  getVisualProviderForModel,
  isSupportedCopyModel,
  isSupportedCopyProvider,
  isSupportedGeminiModel,
  resolveDefaultCopyModel,
  resolveDefaultCopyProvider,
  resolveDefaultGeminiModel
} from "@/types/adcraft"
import { renderAdComposition } from "./canvas-renderer"
import {
  MAX_IMAGE_DIMENSION,
  MIN_IMAGE_DIMENSION,
  extractImageMetadataFromDataUrl,
  hasDisallowedImagePayload,
  probeImageInBrowser,
  validateImageDimensions
} from "./image-asset-helpers"
import {
  AdExportFormat,
  BatchExportSummary,
  DEFAULT_COMPOSITION_STYLING,
  DEFAULT_EXPORT_FORMAT,
  DEFAULT_EXPORT_QUALITY,
  LastExportResult,
  buildAdCompositionInput,
  buildAdExportFileName,
  buildFourPresetVariations,
  buildVariationCompositionInput,
  createAdVariation,
  deduplicateExportFileName,
  deriveBadgeTextFromConfig,
  resolveInitialCompositionStyling,
  resolveVariationBackground,
  resolveVariationBadgeText
} from "./composition-helpers"

export type {
  AdExportFormat,
  BatchExportSummary,
  LastExportResult
} from "./composition-helpers"
export {
  MAX_IMAGE_DIMENSION,
  MIN_IMAGE_DIMENSION,
  extractImageMetadataFromDataUrl,
  validateImageDimensions
} from "./image-asset-helpers"

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024 // 10MB
export const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"]
export const MIN_BACKGROUND_PROMPT_LENGTH = 10
export const MAX_BACKGROUND_PROMPT_LENGTH = 700
export const DEFAULT_VISUAL_PROVIDER: VisualProvider = "stability"
export const DEFAULT_VISUAL_MODEL: SupportedVisualModel = "stability-image-ultra"
export const MAX_BACKGROUND_HISTORY = 6
export const MAX_STABILITY_SEED = 4294967295
export const CLIENT_COPY_REQUEST_TIMEOUT_MS = 65000
export const CLIENT_VISUAL_REQUEST_TIMEOUT_MS = 45000
export const RASTER_IMAGE_DATA_URL_REGEX =
  /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/i

/**
 * Validates that a generated visual data URL is a non-empty base64-encoded raster image (webp, png, or jpeg).
 */
export function isValidRasterImageDataUrl(dataUrl: unknown): dataUrl is string {
  if (typeof dataUrl !== "string") return false
  return RASTER_IMAGE_DATA_URL_REGEX.test(dataUrl.trim())
}

export const CORE_CONFIG_FIELDS: (keyof AdStudioConfig)[] = [
  "productName",
  "productDescription",
  "productFeatures",
  "platform",
  "format",
  "tone",
  "targetAudience",
  "brandName",
  "price",
  "offer",
  "campaignObjective",
  "callToAction"
]

export interface AdStudioAsset {
  file: File | null
  dataUrl: string | null
  name: string | null
  size: number | null
  width?: number | null
  height?: number | null
  hasAlpha?: boolean | null
  mimeType?: string | null
}

export interface AdStudioConfig {
  productName: string
  productDescription: string
  targetAudience: string
  productFeatures: string[]
  price: string
  offer: string
  campaignObjective: string
  platform: AdPlatform
  tone: AdTone
  format: AdFormatName
  callToAction: string
  brandName: string
}

export interface EditableAdCopy {
  headline: string
  primaryText: string
  description: string
  callToAction: string
  backgroundPrompt: string
}

export interface GeneratedBackgroundItem {
  id: string
  visual: GeneratedAdVisual
  promptUsed: string
  negativePromptUsed: string
  formatUsed: AdFormatName
  providerUsed?: VisualProvider
  modelUsed: SupportedVisualModel | SupportedStabilityModel
  width: number
  height: number
  aspectRatio: string
  stabilityAspectRatio: string
  generatedAt: string
}

export type CopyFailurePhase =
  | "request_preparation"
  | "fetch"
  | "response_headers"
  | "response_stream"
  | "response_parsing"
  | "retry"
  | "completed"

const ALLOWED_COPY_FAILURE_PHASES = new Set<CopyFailurePhase>([
  "request_preparation",
  "fetch",
  "response_headers",
  "response_stream",
  "response_parsing",
  "retry",
  "completed"
])

export interface CopyGenerationErrorDetails {
  message: string
  code?: string
  requestId?: string
  status?: number
  provider?: CopyProvider
  upstreamStatus?: number
  providerErrorCode?: number | string
  providerReason?: string
  finishReason?: string
  retryCount?: number
  retryAfterSeconds?: number
  modelId?: string
  timeoutMs?: number
  failurePhase?: CopyFailurePhase
  attempt?: number
  headersDurationMs?: number
  streamDurationMs?: number
}

export interface GeneratedCopyMetadata {
  provider: CopyProvider
  model: string
  source: "ai" | "template"
}

const SAFE_DIAGNOSTIC_TOKEN_REGEX = /^[A-Za-z0-9._:-]{1,64}$/
const SAFE_MODEL_ID_REGEX = /^[A-Za-z0-9@._:/-]{1,100}$/

function sanitizeClientErrorMessage(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback
  const sanitized = raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/AIza[0-9A-Za-z\-_]{10,}/g, "[REDACTED_KEY]")
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/https?:\/\/[^\s]+/gi, "[REDACTED_URL]")
    .trim()
  if (!sanitized) return fallback
  return sanitized.length > 300 ? `${sanitized.slice(0, 297)}...` : sanitized
}

function sanitizeClientDiagnosticToken(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined
  const trimmed = raw.trim()
  if (!trimmed || !SAFE_DIAGNOSTIC_TOKEN_REGEX.test(trimmed)) {
    return undefined
  }
  return trimmed
}

function sanitizeClientModelId(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined
  const trimmed = raw.trim()
  if (!trimmed || !SAFE_MODEL_ID_REGEX.test(trimmed)) {
    return undefined
  }
  return trimmed
}

export interface NavigationBlocker {
  owningStep: 1 | 2 | 3 | 4
  message: string
  fieldKey?: string
  source: "navigation" | "copy-prerequisite" | "visual-prerequisite"
}

export interface AdStudioState {
  currentStep: number
  config: AdStudioConfig
  productImage: AdStudioAsset
  logoImage: AdStudioAsset
  validationErrors: Record<string, string>
  navigationError: string | null
  navigationBlocker?: NavigationBlocker | null
  copyProvider: CopyProvider
  copyModel: SupportedCopyModel
  generatedCopy: GeneratedAdCopy | null
  generatedCopyMeta?: GeneratedCopyMetadata | null
  editableCopy: EditableAdCopy
  isGeneratingCopy: boolean
  copyGenerationError: string | null
  copyGenerationErrorDetails?: CopyGenerationErrorDetails | null
  copyFieldErrors: Record<string, string>
  isCopyStale: boolean
  visualProvider: VisualProvider
  visualModel: SupportedVisualModel
  negativePrompt: string
  visualSeed: string
  generatedBackgrounds: GeneratedBackgroundItem[]
  selectedBackgroundId: string | null
  isGeneratingVisual: boolean
  visualGenerationError: string | null
  staleVisualAcknowledged: boolean
  compositionStyling?: AdCompositionStyling
  editableBadgeText?: string
  exportFormat?: AdExportFormat
  exportQuality?: number
  variations?: AdVariation[]
  activeVariationId?: string
}

export const initialStudioConfig: AdStudioConfig = {
  productName: "",
  productDescription: "",
  targetAudience: "",
  productFeatures: [],
  price: "",
  offer: "",
  campaignObjective: "",
  platform: "instagram",
  tone: "professional",
  format: "square",
  callToAction: "",
  brandName: ""
}

export const initialAsset: AdStudioAsset = {
  file: null,
  dataUrl: null,
  name: null,
  size: null
}

export const initialEditableCopy: EditableAdCopy = {
  headline: "",
  primaryText: "",
  description: "",
  callToAction: "",
  backgroundPrompt: ""
}

/**
 * Validates whether an uploaded image file conforms to allowed MIME types and size limit.
 */
export function validateImageFile(file: File): { valid: boolean; error?: string } {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return {
      valid: false,
      error: `Unsupported image format (${file.type || "unknown"}). Only PNG, JPEG, and WebP are supported.`
    }
  }

  if (file.size <= 0) {
    return {
      valid: false,
      error: "Image file is empty. Please choose a valid PNG, JPEG, or WebP image."
    }
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1)
    return {
      valid: false,
      error: `File size exceeds the 10MB limit (${sizeMb}MB). Please choose a smaller image.`
    }
  }

  return { valid: true }
}

/**
 * Reads a browser File object as a Base64 data URL.
 */
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result)
      } else {
        reject(new Error("Failed to read file as data URL"))
      }
    }
    reader.onerror = () => {
      reject(reader.error || new Error("Failed to read file"))
    }
    reader.readAsDataURL(file)
  })
}

/**
 * Validates Step 1 configuration inputs according to the AdGenerationRequestSchema rules.
 */
export function validateConfigStep1(config: AdStudioConfig): {
  valid: boolean
  errors: Record<string, string>
} {
  const errors: Record<string, string> = {}

  const trimmedName = config.productName.trim()
  if (!trimmedName) {
    errors.productName = "Product name is required"
  } else if (trimmedName.length > 120) {
    errors.productName = "Product name cannot exceed 120 characters"
  }

  const trimmedDesc = config.productDescription.trim()
  if (!trimmedDesc) {
    errors.productDescription = "Product description is required"
  } else if (trimmedDesc.length < 5) {
    errors.productDescription = "Product description must be at least 5 characters"
  } else if (trimmedDesc.length > 2000) {
    errors.productDescription = "Product description cannot exceed 2000 characters"
  }

  if (config.productFeatures && config.productFeatures.length > 0) {
    if (config.productFeatures.length > 10) {
      errors.productFeatures = "Maximum 10 product features allowed"
    } else {
      const invalidFeature = config.productFeatures.find((f) => f.trim().length > 200)
      if (invalidFeature) {
        errors.productFeatures = "Product features cannot exceed 200 characters each"
      }
    }
  }

  if (config.targetAudience && config.targetAudience.trim().length > 300) {
    errors.targetAudience = "Target audience cannot exceed 300 characters"
  }

  if (config.price && config.price.trim().length > 50) {
    errors.price = "Price cannot exceed 50 characters"
  }

  if (config.offer && config.offer.trim().length > 100) {
    errors.offer = "Offer cannot exceed 100 characters"
  }

  if (config.campaignObjective && config.campaignObjective.trim().length > 80) {
    errors.campaignObjective = "Campaign objective cannot exceed 80 characters"
  }

  if (config.callToAction && config.callToAction.trim().length > 60) {
    errors.callToAction = "Call to action cannot exceed 60 characters"
  }

  if (config.brandName && config.brandName.trim().length > 100) {
    errors.brandName = "Brand name cannot exceed 100 characters"
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors
  }
}

/**
 * Validates Step 2 editable copy according to GeneratedAdCopy length constraints.
 */
export function validateConfigStep2(copy: EditableAdCopy): {
  valid: boolean
  errors: Record<string, string>
} {
  const errors: Record<string, string> = {}

  const headline = copy.headline.trim()
  if (!headline) {
    errors.headline = "Headline is required"
  } else if (headline.length < 3) {
    errors.headline = "Headline must be at least 3 characters"
  } else if (headline.length > 150) {
    errors.headline = "Headline cannot exceed 150 characters"
  }

  const primaryText = copy.primaryText.trim()
  if (!primaryText) {
    errors.primaryText = "Primary text is required"
  } else if (primaryText.length < 10) {
    errors.primaryText = "Primary text must be at least 10 characters"
  } else if (primaryText.length > 600) {
    errors.primaryText = "Primary text cannot exceed 600 characters"
  }

  const description = copy.description.trim()
  if (!description) {
    errors.description = "Description is required"
  } else if (description.length < 5) {
    errors.description = "Description must be at least 5 characters"
  } else if (description.length > 350) {
    errors.description = "Description cannot exceed 350 characters"
  }

  const cta = copy.callToAction.trim()
  if (!cta) {
    errors.callToAction = "Call to action is required"
  } else if (cta.length < 2) {
    errors.callToAction = "Call to action must be at least 2 characters"
  } else if (cta.length > 60) {
    errors.callToAction = "Call to action cannot exceed 60 characters"
  }

  const bgPrompt = copy.backgroundPrompt.trim()
  if (!bgPrompt) {
    errors.backgroundPrompt = "Background prompt is required"
  } else if (bgPrompt.length < MIN_BACKGROUND_PROMPT_LENGTH) {
    errors.backgroundPrompt = `Background prompt must be at least ${MIN_BACKGROUND_PROMPT_LENGTH} characters`
  } else if (bgPrompt.length > MAX_BACKGROUND_PROMPT_LENGTH) {
    errors.backgroundPrompt = `Background prompt cannot exceed ${MAX_BACKGROUND_PROMPT_LENGTH} characters`
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors
  }
}

export interface VisualStepValidationInput {
  backgroundPrompt: string
  visualProvider?: VisualProvider | string
  visualModel?: SupportedVisualModel | string
  negativePrompt?: string
  visualSeed?: string
}

/**
 * Validates Step 3 multi-provider visual generation parameters according to model capabilities.
 * Uses the unified 10-700 background prompt bounds shared with Step 2 (within API schema 5-1000).
 */
export function validateConfigStep3(input: VisualStepValidationInput): {
  valid: boolean
  errors: Record<string, string>
  parsedSeed?: number
} {
  const errors: Record<string, string> = {}

  const bgPrompt = (input.backgroundPrompt ?? "").trim()
  if (!bgPrompt) {
    errors.backgroundPrompt = "Background prompt is required"
  } else if (bgPrompt.length < MIN_BACKGROUND_PROMPT_LENGTH) {
    errors.backgroundPrompt = `Background prompt must be at least ${MIN_BACKGROUND_PROMPT_LENGTH} characters`
  } else if (bgPrompt.length > MAX_BACKGROUND_PROMPT_LENGTH) {
    errors.backgroundPrompt = `Background prompt cannot exceed ${MAX_BACKGROUND_PROMPT_LENGTH} characters`
  }

  let resolvedProvider: VisualProvider = getVisualProviderForModel(input.visualModel)
  if (input.visualProvider !== undefined) {
    if (
      !SUPPORTED_VISUAL_PROVIDERS.includes(input.visualProvider as VisualProvider)
    ) {
      errors.visualProvider = `Provider must be one of: ${SUPPORTED_VISUAL_PROVIDERS.join(", ")}`
    } else {
      resolvedProvider = input.visualProvider as VisualProvider
    }
  }

  let resolvedModel: SupportedVisualModel = getDefaultModelForProvider(resolvedProvider)
  if (input.visualModel !== undefined) {
    if (
      !SUPPORTED_VISUAL_MODELS.includes(input.visualModel as SupportedVisualModel)
    ) {
      errors.visualModel = `Model must be one of: ${SUPPORTED_VISUAL_MODELS.join(", ")}`
    } else {
      const candidate = input.visualModel as SupportedVisualModel
      const modelCapability = VISUAL_MODEL_CAPABILITIES[candidate]
      if (!errors.visualProvider && modelCapability.provider !== resolvedProvider) {
        errors.visualModel = `Model '${candidate}' is not supported by provider '${resolvedProvider}'`
      } else {
        resolvedModel = candidate
      }
    }
  }

  const capability = VISUAL_MODEL_CAPABILITIES[resolvedModel]

  if (capability.supportsNegativePrompt) {
    const negPrompt = (input.negativePrompt ?? "").trim()
    if (negPrompt.length > 500) {
      errors.negativePrompt = "Negative prompt cannot exceed 500 characters"
    }
  }

  let parsedSeed: number | undefined
  if (capability.supportsSeed) {
    const rawSeed = (input.visualSeed ?? "").trim()
    if (rawSeed !== "") {
      if (!/^\d+$/.test(rawSeed)) {
        errors.visualSeed = "Seed must be a non-negative whole integer"
      } else {
        const numericSeed = Number(rawSeed)
        if (
          !Number.isSafeInteger(numericSeed) ||
          numericSeed < 0 ||
          numericSeed > MAX_STABILITY_SEED
        ) {
          errors.visualSeed = `Seed must be an integer between 0 and ${MAX_STABILITY_SEED}`
        } else {
          parsedSeed = numericSeed
        }
      }
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    parsedSeed
  }
}

/**
 * Resolves navigation blocker ownership when Step 2 copy validation fails.
 * Attributes shared backgroundPrompt errors to Step 3 when already on Step 3.
 */
export function resolveStep2ValidationBlocker(
  currentStep: number,
  errors: Record<string, string>
): {
  blocker: NavigationBlocker
  isStep3BackgroundPrompt: boolean
} | null {
  const firstEntry = Object.entries(errors)[0]
  if (!firstEntry) {
    return null
  }
  const [fieldKey, message] = firstEntry
  const isStep3BackgroundPrompt =
    currentStep === 3 && fieldKey === "backgroundPrompt"
  return {
    blocker: {
      owningStep: isStep3BackgroundPrompt ? 3 : 2,
      fieldKey,
      message,
      source: "navigation"
    },
    isStep3BackgroundPrompt
  }
}

export interface UseAdStudioOptions {
  defaultCopyProvider?: CopyProvider
  defaultCopyModel?: SupportedCopyModel
  defaultGeminiModel?: SupportedGeminiModel
}

/**
 * Custom hook to manage the AdCraft Studio configuration, assets, validation,
 * multi-provider AI copy generation, copy editing, and multi-step workflow state.
 */
export function useAdStudio(
  initialState?: Partial<AdStudioState>,
  options?: UseAdStudioOptions
) {
  const hasOptionModel = isSupportedCopyModel(options?.defaultCopyModel)
  const resolvedDefaultCopyProvider: CopyProvider = isSupportedCopyProvider(
    options?.defaultCopyProvider
  )
    ? options.defaultCopyProvider
    : hasOptionModel
      ? getCopyProviderForModel(options?.defaultCopyModel)
      : DEFAULT_COPY_PROVIDER
  const resolvedDefaultGeminiModel: SupportedGeminiModel =
    isSupportedGeminiModel(options?.defaultGeminiModel)
      ? options!.defaultGeminiModel
      : resolvedDefaultCopyProvider === "gemini" &&
        isSupportedGeminiModel(options?.defaultCopyModel)
        ? options!.defaultCopyModel
        : resolveDefaultGeminiModel()
  const resolvedDefaultCopyModel: SupportedCopyModel =
    hasOptionModel &&
      getCopyProviderForModel(options?.defaultCopyModel) ===
      resolvedDefaultCopyProvider
      ? (options!.defaultCopyModel as SupportedCopyModel)
      : resolvedDefaultCopyProvider === "gemini"
        ? resolvedDefaultGeminiModel
        : resolveDefaultCopyModel(resolvedDefaultCopyProvider)

  const resolveProviderDefaultModel = useCallback(
    (provider: CopyProvider): SupportedCopyModel => {
      if (provider === "gemini") {
        return resolvedDefaultGeminiModel
      }
      if (provider === resolvedDefaultCopyProvider) {
        return resolvedDefaultCopyModel
      }
      return getDefaultCopyModelForProvider(provider)
    },
    [
      resolvedDefaultCopyModel,
      resolvedDefaultCopyProvider,
      resolvedDefaultGeminiModel
    ]
  )

  const hasInitialModel = isSupportedCopyModel(initialState?.copyModel)
  const initialCopyProvider: CopyProvider = isSupportedCopyProvider(
    initialState?.copyProvider
  )
    ? initialState.copyProvider
    : hasInitialModel
      ? getCopyProviderForModel(initialState?.copyModel)
      : resolvedDefaultCopyProvider
  const initialCopyModel: SupportedCopyModel =
    hasInitialModel &&
      getCopyProviderForModel(initialState?.copyModel) === initialCopyProvider
      ? (initialState!.copyModel as SupportedCopyModel)
      : initialState?.copyProvider
        ? initialCopyProvider === "gemini"
          ? resolvedDefaultGeminiModel
          : getDefaultCopyModelForProvider(initialCopyProvider)
        : resolvedDefaultCopyModel

  const initialVisualModel: SupportedVisualModel =
    initialState?.visualModel ?? DEFAULT_VISUAL_MODEL
  const initialVisualProvider: VisualProvider =
    initialState?.visualProvider ??
    (initialState?.visualModel
      ? getVisualProviderForModel(initialState.visualModel)
      : DEFAULT_VISUAL_PROVIDER)

  const [currentStep, setCurrentStep] = useState<number>(initialState?.currentStep ?? 1)
  const [config, setConfig] = useState<AdStudioConfig>({
    ...initialStudioConfig,
    ...initialState?.config
  })
  const [productImage, setProductImage] = useState<AdStudioAsset>(
    initialState?.productImage ?? initialAsset
  )
  const [logoImage, setLogoImage] = useState<AdStudioAsset>(
    initialState?.logoImage ?? initialAsset
  )
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>(
    initialState?.validationErrors ?? {}
  )
  const [navigationError, setNavigationError] = useState<string | null>(
    initialState?.navigationError ?? null
  )
  const [navigationBlocker, setNavigationBlocker] =
    useState<NavigationBlocker | null>(() =>
      initialState?.navigationBlocker ?? null
    )

  // Step 2 Copy Generation & Editing state
  const [copyProvider, setCopyProvider] = useState<CopyProvider>(initialCopyProvider)
  const [copyModel, setCopyModel] = useState<SupportedCopyModel>(initialCopyModel)
  const [generatedCopyMeta, setGeneratedCopyMeta] =
    useState<GeneratedCopyMetadata | null>(
      initialState?.generatedCopyMeta ?? null
    )
  const [generatedCopy, setGeneratedCopy] = useState<GeneratedAdCopy | null>(
    initialState?.generatedCopy ?? null
  )
  const [backgroundPrompt, setBackgroundPrompt] = useState<string>(
    initialState?.editableCopy?.backgroundPrompt ??
    initialEditableCopy.backgroundPrompt
  )
  const [isGeneratingCopy, setIsGeneratingCopy] = useState<boolean>(
    initialState?.isGeneratingCopy ?? false
  )
  const [copyGenerationError, setCopyGenerationError] = useState<string | null>(
    initialState?.copyGenerationError ?? null
  )
  const [copyGenerationErrorDetails, setCopyGenerationErrorDetails] =
    useState<CopyGenerationErrorDetails | null>(
      initialState?.copyGenerationErrorDetails ?? null
    )
  const [copyFieldErrors, setCopyFieldErrors] = useState<Record<string, string>>(
    initialState?.copyFieldErrors ?? {}
  )
  const [isCopyStale, setIsCopyStale] = useState<boolean>(
    initialState?.isCopyStale ?? false
  )

  // Step 3 Visual Generation & Background Selection state
  const [visualProvider, setVisualProvider] = useState<VisualProvider>(
    initialVisualProvider
  )
  const [visualModel, setVisualModel] = useState<SupportedVisualModel>(
    initialVisualModel
  )
  const [negativePrompt, setNegativePrompt] = useState<string>(
    initialState?.negativePrompt ?? ""
  )
  const [visualSeed, setVisualSeed] = useState<string>(
    initialState?.visualSeed ?? ""
  )
  const [generatedBackgrounds, setGeneratedBackgrounds] = useState<GeneratedBackgroundItem[]>(
    initialState?.generatedBackgrounds ?? []
  )
  const [selectedBackgroundId, setSelectedBackgroundId] = useState<string | null>(
    initialState?.selectedBackgroundId ??
    (initialState?.generatedBackgrounds?.[0]?.id ?? null)
  )
  const [isGeneratingVisual, setIsGeneratingVisual] = useState<boolean>(
    initialState?.isGeneratingVisual ?? false
  )
  const [visualGenerationError, setVisualGenerationError] = useState<string | null>(
    initialState?.visualGenerationError ?? null
  )
  const [visualFieldErrors, setVisualFieldErrors] = useState<Record<string, string>>({})
  const [staleVisualAcknowledged, setStaleVisualAcknowledged] = useState<boolean>(
    initialState?.staleVisualAcknowledged ?? false
  )

  // Step 4 Multi-Variation Composition Editing & Export state
  const [variations, setVariations] = useState<AdVariation[]>(() => {
    if (initialState?.variations && initialState.variations.length > 0) {
      return initialState.variations
    }
    const baseCfg = {
      ...initialStudioConfig,
      ...initialState?.config
    }
    const initialStyling = initialState?.compositionStyling
      ? { ...DEFAULT_COMPOSITION_STYLING, ...initialState.compositionStyling }
      : resolveInitialCompositionStyling(initialState?.generatedCopy)
    return [
      createAdVariation({
        id: "var-1",
        name: "Variation 1 — Primary",
        preset: "custom",
        config: baseCfg,
        generatedCopy: initialState?.generatedCopy ?? null,
        baseEditableCopy:
          initialState?.editableCopy ??
          initialState?.generatedCopy ??
          initialEditableCopy,
        badgeText: initialState?.editableBadgeText,
        badgeCustomized: initialState?.editableBadgeText !== undefined,
        backgroundId: null,
        overrideStyling: initialStyling,
        preserveEmptyCopy: true
      })
    ]
  })
  const [activeVariationId, setActiveVariationId] = useState<string>(
    () =>
      initialState?.activeVariationId ||
      initialState?.variations?.[0]?.id ||
      "var-1"
  )
  const [exportFormat, setExportFormat] = useState<AdExportFormat>(
    initialState?.exportFormat ?? DEFAULT_EXPORT_FORMAT
  )
  const [exportQuality, setExportQuality] = useState<number>(
    initialState?.exportQuality ?? DEFAULT_EXPORT_QUALITY
  )
  const [isExporting, setIsExporting] = useState<boolean>(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [lastBatchExportSummary, setLastBatchExportSummary] =
    useState<BatchExportSummary | null>(null)

  // Monotonic sequence counters for race condition prevention
  const productSelectionSeqRef = useRef<number>(0)
  const logoSelectionSeqRef = useRef<number>(0)
  const copyGenerationSeqRef = useRef<number>(0)
  const isGeneratingCopyRef = useRef<boolean>(false)
  const copyAbortControllerRef = useRef<AbortController | null>(null)
  const copyTimeoutIdRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const generatedCopyRef = useRef<GeneratedAdCopy | null>(
    initialState?.generatedCopy ?? null
  )
  const isCompositionCustomizedRef = useRef<boolean>(
    Boolean(initialState?.compositionStyling)
  )
  const variationSeqRef = useRef<number>(1)
  const variationsRef = useRef<AdVariation[]>(variations)
  variationsRef.current = variations
  const activeVariationIdRef = useRef<string>(activeVariationId)
  activeVariationIdRef.current = activeVariationId
  const visualGenerationSeqRef = useRef<number>(0)
  const isGeneratingVisualRef = useRef<boolean>(false)
  const visualAbortControllerRef = useRef<AbortController | null>(null)
  const visualTimeoutIdRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const exportSeqRef = useRef<number>(0)
  const isExportingRef = useRef<boolean>(false)
  const pendingRevokeTimersRef = useRef<
    Map<ReturnType<typeof setTimeout>, () => void>
  >(new Map())
  const isMountedRef = useRef<boolean>(true)

  const clearPendingCopyRequest = useCallback(() => {
    if (copyTimeoutIdRef.current !== null) {
      clearTimeout(copyTimeoutIdRef.current)
      copyTimeoutIdRef.current = null
    }
    if (copyAbortControllerRef.current) {
      copyAbortControllerRef.current.abort()
      copyAbortControllerRef.current = null
    }
  }, [])

  const clearPendingVisualRequest = useCallback(() => {
    if (visualTimeoutIdRef.current !== null) {
      clearTimeout(visualTimeoutIdRef.current)
      visualTimeoutIdRef.current = null
    }
    if (visualAbortControllerRef.current) {
      visualAbortControllerRef.current.abort()
      visualAbortControllerRef.current = null
    }
  }, [])

  const flushPendingRevokeTimers = useCallback(() => {
    const timers = pendingRevokeTimersRef.current
    timers.forEach((revokeFn, timerId) => {
      clearTimeout(timerId)
      try {
        revokeFn()
      } catch {
        // Ignore revocation errors during cleanup
      }
    })
    timers.clear()
  }, [])

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      productSelectionSeqRef.current++
      logoSelectionSeqRef.current++
      copyGenerationSeqRef.current++
      visualGenerationSeqRef.current++
      exportSeqRef.current++
      isGeneratingCopyRef.current = false
      isGeneratingVisualRef.current = false
      isExportingRef.current = false
      clearPendingCopyRequest()
      clearPendingVisualRequest()
      flushPendingRevokeTimers()
    }
  }, [
    clearPendingCopyRequest,
    clearPendingVisualRequest,
    flushPendingRevokeTimers
  ])

  // Derived Step 3 selection & staleness states
  const selectedBackground =
    generatedBackgrounds.find(bg => bg.id === selectedBackgroundId) ?? null
  const generatedVisual = selectedBackground?.visual ?? null

  // Derived active variation & Step 4 single-source composition state
  const activeVariation =
    variations.find(v => v.id === activeVariationId) ?? variations[0]
  const editableCopy: EditableAdCopy = useMemo(
    () => ({
      headline: activeVariation.headline,
      primaryText: activeVariation.primaryText,
      description: activeVariation.description,
      callToAction: activeVariation.callToAction,
      backgroundPrompt
    }),
    [
      activeVariation.callToAction,
      activeVariation.description,
      activeVariation.headline,
      activeVariation.primaryText,
      backgroundPrompt
    ]
  )
  const compositionStyling = activeVariation.styling
  const editableBadgeText = resolveVariationBadgeText(activeVariation, config)
  const isBadgeCustomized = Boolean(activeVariation.badgeCustomized)
  const lastExportResult: LastExportResult | null =
    activeVariation.lastExportResult ?? null
  const activeVariationBackground = resolveVariationBackground(
    activeVariation,
    generatedBackgrounds,
    selectedBackground
  )

  const isVisualPromptStale = Boolean(
    selectedBackground &&
    selectedBackground.promptUsed.trim() !== backgroundPrompt.trim()
  )
  const isVisualFormatStale = Boolean(
    selectedBackground && selectedBackground.formatUsed !== config.format
  )
  const isVisualStale = isVisualPromptStale || isVisualFormatStale

  const compositionState = useMemo(
    () =>
      buildAdCompositionInput({
        config,
        editableCopy,
        badgeText: editableBadgeText,
        productImage,
        logoImage,
        selectedBackground: activeVariationBackground,
        styling: compositionStyling,
        outputFormat: exportFormat,
        quality: exportQuality
      }),
    [
      activeVariationBackground,
      compositionStyling,
      config,
      editableBadgeText,
      editableCopy,
      exportFormat,
      exportQuality,
      logoImage,
      productImage
    ]
  )

  const updateActiveVariation = useCallback(
    (updater: (prev: AdVariation) => AdVariation) => {
      const targetId = activeVariationIdRef.current
      setVariations(prev => {
        const hasTarget = prev.some(v => v.id === targetId)
        const resolvedId = hasTarget ? targetId : prev[0]?.id
        const next = prev.map(v => (v.id === resolvedId ? updater(v) : v))
        variationsRef.current = next
        return next
      })
    },
    []
  )

  const navigationBlockerRef = useRef<NavigationBlocker | null>(navigationBlocker)
  navigationBlockerRef.current = navigationBlocker

  const clearNavigationBlockerState = useCallback(() => {
    setNavigationError(null)
    setNavigationBlocker(null)
  }, [])

  const applyNavigationBlocker = useCallback((blocker: NavigationBlocker) => {
    setNavigationError(blocker.message)
    setNavigationBlocker(blocker)
  }, [])

  const clearNavigationError = clearNavigationBlockerState

  const handleConfigChange = useCallback(
    (field: keyof AdStudioConfig, value: any) => {
      setConfig(prev => ({
        ...prev,
        [field]: value
      }))
      clearNavigationBlockerState()

      // Clear validation error for this field if one was set
      setValidationErrors(prev => {
        if (!prev[field]) return prev
        const next = { ...prev }
        delete next[field]
        return next
      })

      // If copy was already generated and a core field is modified, mark copy as stale
      if (CORE_CONFIG_FIELDS.includes(field) && generatedCopyRef.current) {
        setIsCopyStale(true)
      }

      if (field === "format") {
        setStaleVisualAcknowledged(false)
      }
    },
    [clearNavigationBlockerState]
  )

  const selectImageAsset = useCallback(
    async (
      file: File,
      field: "productImage" | "logoImage",
      seqRef: MutableRefObject<number>,
      setter: Dispatch<SetStateAction<AdStudioAsset>>,
      label: string
    ): Promise<boolean> => {
      const seq = ++seqRef.current

      const validation = validateImageFile(file)
      if (!validation.valid) {
        if (seq === seqRef.current) {
          setValidationErrors(prev => ({
            ...prev,
            [field]: validation.error || `Invalid ${label}`
          }))
        }
        return false
      }

      try {
        const dataUrl = await readFileAsDataUrl(file)
        if (seq !== seqRef.current) {
          return false
        }

        if (hasDisallowedImagePayload(dataUrl)) {
          setValidationErrors(prev => ({
            ...prev,
            [field]: "File content does not match a valid PNG, JPEG, or WebP image."
          }))
          return false
        }

        let meta = extractImageMetadataFromDataUrl(dataUrl)
        if (!meta) {
          const domDims = await probeImageInBrowser(dataUrl)
          if (seq !== seqRef.current) {
            return false
          }
          if (domDims) {
            meta = {
              width: domDims.width,
              height: domDims.height,
              mimeType:
                file.type === "image/jpeg" || file.type === "image/webp"
                  ? file.type
                  : "image/png",
              hasAlpha: file.type !== "image/jpeg"
            }
          }
        }

        if (meta) {
          const dimCheck = validateImageDimensions(meta.width, meta.height)
          if (!dimCheck.valid) {
            if (seq === seqRef.current) {
              setValidationErrors(prev => ({
                ...prev,
                [field]: dimCheck.error || `Invalid ${label} dimensions`
              }))
            }
            return false
          }
        }

        setter({
          file,
          dataUrl,
          name: file.name,
          size: file.size,
          ...(meta
            ? {
              width: meta.width,
              height: meta.height,
              hasAlpha: meta.hasAlpha,
              mimeType: meta.mimeType
            }
            : {
              mimeType: file.type || null
            })
        })
        setValidationErrors(prev => {
          const next = { ...prev }
          delete next[field]
          return next
        })
        return true
      } catch (err: any) {
        if (seq === seqRef.current) {
          const message =
            typeof err?.message === "string" && err.message.trim()
              ? err.message.trim()
              : `Failed to read ${label} file`
          setValidationErrors(prev => ({
            ...prev,
            [field]: message
          }))
        }
        return false
      }
    },
    []
  )

  const handleProductImageSelect = useCallback(
    (file: File): Promise<boolean> =>
      selectImageAsset(
        file,
        "productImage",
        productSelectionSeqRef,
        setProductImage,
        "product image"
      ),
    [selectImageAsset]
  )

  const handleProductImageRemove = useCallback(() => {
    productSelectionSeqRef.current++
    setProductImage(initialAsset)
    setValidationErrors(prev => {
      const next = { ...prev }
      delete next.productImage
      return next
    })
  }, [])

  const handleLogoImageSelect = useCallback(
    (file: File): Promise<boolean> =>
      selectImageAsset(
        file,
        "logoImage",
        logoSelectionSeqRef,
        setLogoImage,
        "logo image"
      ),
    [selectImageAsset]
  )

  const handleLogoImageRemove = useCallback(() => {
    logoSelectionSeqRef.current++
    setLogoImage(initialAsset)
    setValidationErrors(prev => {
      const next = { ...prev }
      delete next.logoImage
      return next
    })
  }, [])

  const applyStep1ValidationErrors = useCallback(
    (errors: Record<string, string>) => {
      setValidationErrors(prev => ({
        ...(prev.productImage ? { productImage: prev.productImage } : {}),
        ...(prev.logoImage ? { logoImage: prev.logoImage } : {}),
        ...errors
      }))
    },
    []
  )

  const runStep1Validation = useCallback(() => {
    const result = validateConfigStep1(config)
    applyStep1ValidationErrors(result.errors)
    return result
  }, [applyStep1ValidationErrors, config])

  const validateStep1 = useCallback(
    (): boolean => runStep1Validation().valid,
    [runStep1Validation]
  )

  const clearCopyErrorState = useCallback(() => {
    setCopyGenerationError(null)
    setCopyGenerationErrorDetails(null)
    setCopyFieldErrors({})
  }, [])

  const applyStep2NavigationFailure = useCallback(
    (
      errors: Record<string, string>,
      options?: { clearVisualErrorWhenStep2Owned?: boolean }
    ) => {
      setCopyFieldErrors(errors)
      const resolved = resolveStep2ValidationBlocker(currentStep, errors)
      if (!resolved) {
        return
      }
      setCopyGenerationError(resolved.blocker.message)
      setCopyGenerationErrorDetails(null)
      if (resolved.isStep3BackgroundPrompt) {
        setVisualFieldErrors(prev => ({
          ...prev,
          backgroundPrompt: resolved.blocker.message
        }))
        setVisualGenerationError(resolved.blocker.message)
      } else if (options?.clearVisualErrorWhenStep2Owned) {
        setVisualGenerationError(null)
      }
      applyNavigationBlocker(resolved.blocker)
    },
    [applyNavigationBlocker, currentStep]
  )

  const validateStep2 = useCallback((): boolean => {
    const { valid, errors } = validateConfigStep2(editableCopy)
    setCopyFieldErrors(errors)
    if (!valid) {
      const firstError = Object.values(errors)[0]
      setCopyGenerationError(firstError)
      setCopyGenerationErrorDetails(null)
      return false
    }
    clearCopyErrorState()
    return true
  }, [clearCopyErrorState, editableCopy])

  const executeCopyGeneration = useCallback(
    async (
      workspaceId?: string,
      override?: { provider?: CopyProvider; model?: SupportedCopyModel },
      options?: { updateActiveVariationOnly?: boolean }
    ): Promise<boolean> => {
      // Prevent duplicate generation requests if one is already in-flight
      if (isGeneratingCopyRef.current) {
        return false
      }

      const step1Result = runStep1Validation()
      if (!step1Result.valid) {
        const firstEntry = Object.entries(step1Result.errors)[0]
        const firstStep1Field = firstEntry?.[0]
        const firstStep1Error =
          firstEntry?.[1] || "Please fix required Step 1 fields."
        clearCopyErrorState()
        applyNavigationBlocker({
          owningStep: 1,
          fieldKey: firstStep1Field,
          source: "copy-prerequisite",
          message: `Complete required Step 1 configuration before generating ad copy: ${firstStep1Error}`
        })
        return false
      }

      const targetProvider: CopyProvider =
        override?.provider && isSupportedCopyProvider(override.provider)
          ? override.provider
          : override?.model && isSupportedCopyModel(override.model)
            ? getCopyProviderForModel(override.model)
            : copyProvider

      const targetModel: SupportedCopyModel =
        override?.model &&
          isSupportedCopyModel(override.model) &&
          getCopyProviderForModel(override.model) === targetProvider
          ? override.model
          : getCopyProviderForModel(copyModel) === targetProvider
            ? copyModel
            : resolveProviderDefaultModel(targetProvider)

      if (targetProvider !== copyProvider) {
        setCopyProvider(targetProvider)
      }
      if (targetModel !== copyModel) {
        setCopyModel(targetModel)
      }

      const seq = ++copyGenerationSeqRef.current
      isGeneratingCopyRef.current = true
      setIsGeneratingCopy(true)
      clearCopyErrorState()
      clearNavigationBlockerState()

      const controller =
        typeof AbortController !== "undefined" ? new AbortController() : null
      copyAbortControllerRef.current = controller
      let clientTimedOut = false
      let clientTimeoutId: ReturnType<typeof setTimeout> | null = null
      let abortListener: (() => void) | null = null

      try {
        const payload: Record<string, any> = {
          provider: targetProvider,
          productName: config.productName.trim(),
          productDescription: config.productDescription.trim(),
          platform: config.platform,
          tone: config.tone,
          format: config.format,
          model: targetModel
        }

        if (config.productFeatures && config.productFeatures.length > 0) {
          payload.productFeatures = config.productFeatures
        }
        if (config.targetAudience?.trim()) {
          payload.targetAudience = config.targetAudience.trim()
        }
        if (config.brandName?.trim()) {
          payload.brandName = config.brandName.trim()
        }
        if (config.price?.trim()) {
          payload.price = config.price.trim()
        }
        if (config.offer?.trim()) {
          payload.offer = config.offer.trim()
        }
        if (config.campaignObjective?.trim()) {
          payload.campaignObjective = config.campaignObjective.trim()
        }
        if (config.callToAction?.trim()) {
          payload.callToAction = config.callToAction.trim()
        }
        if (workspaceId) {
          payload.workspaceId = workspaceId
        }

        const abortPromise =
          controller !== null
            ? new Promise<never>((_resolve, reject) => {
              abortListener = () => {
                const abortErr = new Error("The operation was aborted.")
                abortErr.name = "AbortError"
                reject(abortErr)
              }
              if (controller.signal.aborted) {
                abortListener()
                return
              }
              controller.signal.addEventListener("abort", abortListener, {
                once: true
              })
              clientTimeoutId = setTimeout(() => {
                clientTimedOut = true
                controller.abort()
              }, CLIENT_COPY_REQUEST_TIMEOUT_MS)
              copyTimeoutIdRef.current = clientTimeoutId
            })
            : null

        const fetchPromise = fetch("/api/adcraft/generate-copy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          ...(controller ? { signal: controller.signal } : {})
        })

        const res = abortPromise
          ? await Promise.race([fetchPromise, abortPromise])
          : await fetchPromise

        // Guard against superseded requests
        if (seq !== copyGenerationSeqRef.current) {
          return false
        }

        let data: any = null
        try {
          const jsonPromise = res.json()
          data = abortPromise
            ? await Promise.race([jsonPromise, abortPromise])
            : await jsonPromise
        } catch (jsonErr: any) {
          if (clientTimedOut || jsonErr?.name === "AbortError") {
            throw jsonErr
          }
          data = null
        }

        const requestId = sanitizeClientDiagnosticToken(
          res.headers?.get?.("X-Request-Id") ??
          res.headers?.get?.("x-request-id") ??
          data?.requestId
        )

        if (!res.ok || !data?.success) {
          const rawMsg =
            (typeof data?.message === "string" && data.message.trim()) ||
            (typeof data?.error === "string" && data.error.trim()) ||
            `Copy generation failed (${res.status})`
          const errMsg = sanitizeClientErrorMessage(
            rawMsg,
            `Copy generation failed (${res.status})`
          )
          const errorCode = sanitizeClientDiagnosticToken(data?.code)
          const rawDiagnostics =
            data?.diagnostics && typeof data.diagnostics === "object"
              ? data.diagnostics
              : null
          const upstreamStatus =
            typeof rawDiagnostics?.upstreamStatus === "number" &&
              Number.isInteger(rawDiagnostics.upstreamStatus)
              ? rawDiagnostics.upstreamStatus
              : undefined
          const providerErrorCode =
            typeof rawDiagnostics?.providerErrorCode === "number" &&
              Number.isFinite(rawDiagnostics.providerErrorCode)
              ? rawDiagnostics.providerErrorCode
              : sanitizeClientDiagnosticToken(rawDiagnostics?.providerErrorCode)
          const providerReason =
            typeof rawDiagnostics?.providerReason === "string"
              ? sanitizeClientErrorMessage(rawDiagnostics.providerReason, "") ||
              undefined
              : undefined
          const finishReason = sanitizeClientDiagnosticToken(
            rawDiagnostics?.finishReason
          )
          const retryCount =
            typeof rawDiagnostics?.retryCount === "number" &&
              Number.isInteger(rawDiagnostics.retryCount) &&
              rawDiagnostics.retryCount >= 0
              ? rawDiagnostics.retryCount
              : undefined
          const retryAfterSeconds =
            typeof rawDiagnostics?.retryAfterSeconds === "number" &&
              Number.isFinite(rawDiagnostics.retryAfterSeconds) &&
              rawDiagnostics.retryAfterSeconds >= 0
              ? rawDiagnostics.retryAfterSeconds
              : undefined
          const modelId = sanitizeClientModelId(rawDiagnostics?.modelId)
          const timeoutMs =
            typeof rawDiagnostics?.timeoutMs === "number" &&
              Number.isFinite(rawDiagnostics.timeoutMs) &&
              rawDiagnostics.timeoutMs > 0
              ? Math.round(rawDiagnostics.timeoutMs)
              : undefined
          const failurePhase =
            typeof rawDiagnostics?.failurePhase === "string" &&
              ALLOWED_COPY_FAILURE_PHASES.has(
                rawDiagnostics.failurePhase as CopyFailurePhase
              )
              ? (rawDiagnostics.failurePhase as CopyFailurePhase)
              : undefined
          const attempt =
            typeof rawDiagnostics?.attempt === "number" &&
              Number.isInteger(rawDiagnostics.attempt) &&
              rawDiagnostics.attempt >= 1
              ? rawDiagnostics.attempt
              : undefined
          const headersDurationMs =
            typeof rawDiagnostics?.headersDurationMs === "number" &&
              Number.isFinite(rawDiagnostics.headersDurationMs) &&
              rawDiagnostics.headersDurationMs >= 0
              ? Math.round(rawDiagnostics.headersDurationMs)
              : undefined
          const streamDurationMs =
            typeof rawDiagnostics?.streamDurationMs === "number" &&
              Number.isFinite(rawDiagnostics.streamDurationMs) &&
              rawDiagnostics.streamDurationMs >= 0
              ? Math.round(rawDiagnostics.streamDurationMs)
              : undefined

          setCopyGenerationError(errMsg)
          setCopyGenerationErrorDetails({
            message: errMsg,
            ...(errorCode ? { code: errorCode } : {}),
            ...(requestId ? { requestId } : {}),
            ...(typeof res.status === "number" ? { status: res.status } : {}),
            provider: targetProvider,
            ...(upstreamStatus !== undefined ? { upstreamStatus } : {}),
            ...(providerErrorCode !== undefined ? { providerErrorCode } : {}),
            ...(providerReason ? { providerReason } : {}),
            ...(finishReason ? { finishReason } : {}),
            ...(retryCount !== undefined ? { retryCount } : {}),
            ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
            ...(modelId ? { modelId } : {}),
            ...(timeoutMs !== undefined ? { timeoutMs } : {}),
            ...(failurePhase ? { failurePhase } : {}),
            ...(attempt !== undefined ? { attempt } : {}),
            ...(headersDurationMs !== undefined ? { headersDurationMs } : {}),
            ...(streamDurationMs !== undefined ? { streamDurationMs } : {})
          })
          return false
        }

        const copy: GeneratedAdCopy = data.data.copy
        const meta = data?.data?.metadata
        const resolvedProvider: CopyProvider = isSupportedCopyProvider(
          meta?.provider
        )
          ? meta.provider
          : targetProvider
        const resolvedSource: "ai" | "template" =
          meta?.source === "template" || resolvedProvider === "template"
            ? "template"
            : "ai"

        if (options?.updateActiveVariationOnly) {
          updateActiveVariation(prev => ({
            ...prev,
            headline: copy.headline,
            primaryText: copy.primaryText,
            description: copy.description,
            callToAction: copy.callToAction
          }))
          setExportError(null)
          return true
        }

        generatedCopyRef.current = copy
        setGeneratedCopy(copy)
        setGeneratedCopyMeta({
          provider: resolvedProvider,
          model:
            typeof meta?.model === "string" && meta.model.trim()
              ? meta.model
              : targetModel,
          source: resolvedSource
        })
        setBackgroundPrompt(copy.backgroundPrompt)
        const nextStyling = !isCompositionCustomizedRef.current
          ? resolveInitialCompositionStyling(copy)
          : variationsRef.current.find(v => v.id === activeVariationIdRef.current)
            ?.styling || resolveInitialCompositionStyling(copy)
        const initialVariation = createAdVariation({
          id: "var-1",
          name: "Variation 1 — Primary",
          preset: "custom",
          config,
          generatedCopy: copy,
          baseEditableCopy: copy,
          overrideStyling: nextStyling
        })
        variationSeqRef.current = 1
        variationsRef.current = [initialVariation]
        activeVariationIdRef.current = "var-1"
        setVariations([initialVariation])
        setActiveVariationId("var-1")
        setLastBatchExportSummary(null)
        setIsCopyStale(false)
        setStaleVisualAcknowledged(false)
        setCurrentStep(2)
        return true
      } catch (err: any) {
        if (seq !== copyGenerationSeqRef.current) {
          return false
        }
        if (clientTimedOut) {
          const timeoutSeconds = Math.max(
            1,
            Math.round(CLIENT_COPY_REQUEST_TIMEOUT_MS / 1000)
          )
          const timeoutMsg = `Copy generation timed out after ${timeoutSeconds} seconds waiting for the server response. Please try again or switch providers.`
          setCopyGenerationError(timeoutMsg)
          setCopyGenerationErrorDetails({
            message: timeoutMsg,
            code: "CLIENT_TIMEOUT",
            provider: targetProvider,
            modelId: targetModel,
            timeoutMs: CLIENT_COPY_REQUEST_TIMEOUT_MS
          })
          return false
        }
        if (err?.name === "AbortError") {
          const cancelMsg = "Copy generation request was cancelled."
          setCopyGenerationError(cancelMsg)
          setCopyGenerationErrorDetails({
            message: cancelMsg,
            code: "REQUEST_ABORTED",
            provider: targetProvider,
            modelId: targetModel
          })
          return false
        }
        const msg = sanitizeClientErrorMessage(
          err?.message,
          "Network error while generating ad copy"
        )
        setCopyGenerationError(msg)
        setCopyGenerationErrorDetails({
          message: msg,
          code: "NETWORK_ERROR",
          provider: targetProvider
        })
        return false
      } finally {
        if (clientTimeoutId !== null) {
          clearTimeout(clientTimeoutId)
          if (copyTimeoutIdRef.current === clientTimeoutId) {
            copyTimeoutIdRef.current = null
          }
        }
        if (controller !== null && abortListener !== null) {
          controller.signal.removeEventListener("abort", abortListener)
        }
        if (copyAbortControllerRef.current === controller) {
          copyAbortControllerRef.current = null
        }
        if (seq === copyGenerationSeqRef.current) {
          isGeneratingCopyRef.current = false
          setIsGeneratingCopy(false)
        }
      }
    },
    [
      applyNavigationBlocker,
      clearCopyErrorState,
      clearNavigationBlockerState,
      config,
      copyModel,
      copyProvider,
      resolveProviderDefaultModel,
      runStep1Validation,
      updateActiveVariation
    ]
  )

  const handleGenerateCopy = useCallback(
    async (
      workspaceId?: string,
      override?: { provider?: CopyProvider; model?: SupportedCopyModel }
    ): Promise<boolean> =>
      executeCopyGeneration(workspaceId, override, {
        updateActiveVariationOnly: false
      }),
    [executeCopyGeneration]
  )

  const handleRegenerateVariationCopyAI = useCallback(
    async (workspaceId?: string): Promise<boolean> =>
      executeCopyGeneration(workspaceId, undefined, {
        updateActiveVariationOnly: true
      }),
    [executeCopyGeneration]
  )

  const handleCopyProviderChange = useCallback(
    (provider: CopyProvider) => {
      if (!isSupportedCopyProvider(provider)) return
      setCopyProvider(provider)
      setCopyModel(prevModel =>
        getCopyProviderForModel(prevModel) === provider
          ? prevModel
          : resolveProviderDefaultModel(provider)
      )
      clearNavigationBlockerState()
      if (copyGenerationError || copyGenerationErrorDetails) {
        setCopyGenerationError(null)
        setCopyGenerationErrorDetails(null)
      }
    },
    [
      clearNavigationBlockerState,
      copyGenerationError,
      copyGenerationErrorDetails,
      resolveProviderDefaultModel
    ]
  )

  const handleCopyModelChange = useCallback(
    (model: SupportedCopyModel) => {
      if (!isSupportedCopyModel(model)) return
      setCopyProvider(getCopyProviderForModel(model))
      setCopyModel(model)
      clearNavigationBlockerState()
      if (copyGenerationError || copyGenerationErrorDetails) {
        setCopyGenerationError(null)
        setCopyGenerationErrorDetails(null)
      }
    },
    [
      clearNavigationBlockerState,
      copyGenerationError,
      copyGenerationErrorDetails
    ]
  )

  const handleCopyFieldChange = useCallback(
    (field: keyof EditableAdCopy, value: string) => {
      clearNavigationBlockerState()
      if (copyGenerationError || copyGenerationErrorDetails) {
        setCopyGenerationError(null)
        setCopyGenerationErrorDetails(null)
      }
      setCopyFieldErrors(prev => {
        if (!prev[field]) return prev
        const next = { ...prev }
        delete next[field]
        return next
      })
      if (field === "backgroundPrompt") {
        setBackgroundPrompt(value)
        setStaleVisualAcknowledged(false)
        if (visualGenerationError) {
          setVisualGenerationError(null)
        }
        setVisualFieldErrors(prev => {
          if (!prev.backgroundPrompt) return prev
          const next = { ...prev }
          delete next.backgroundPrompt
          return next
        })
      } else {
        updateActiveVariation(prev => ({
          ...prev,
          [field]: value
        }))
        setExportError(null)
      }
    },
    [
      clearNavigationBlockerState,
      copyGenerationError,
      copyGenerationErrorDetails,
      updateActiveVariation,
      visualGenerationError
    ]
  )

  const handleSelectHeadlineAlternative = useCallback(
    (headline: string) => {
      updateActiveVariation(prev => ({
        ...prev,
        headline
      }))
      clearNavigationBlockerState()
      if (copyGenerationError || copyGenerationErrorDetails) {
        setCopyGenerationError(null)
        setCopyGenerationErrorDetails(null)
      }
      setCopyFieldErrors(prev => {
        if (!prev.headline) return prev
        const next = { ...prev }
        delete next.headline
        return next
      })
      setExportError(null)
    },
    [
      clearNavigationBlockerState,
      copyGenerationError,
      copyGenerationErrorDetails,
      updateActiveVariation
    ]
  )

  const handleSelectCopyAlternative = useCallback(
    (primaryText: string) => {
      updateActiveVariation(prev => ({
        ...prev,
        primaryText
      }))
      clearNavigationBlockerState()
      if (copyGenerationError || copyGenerationErrorDetails) {
        setCopyGenerationError(null)
        setCopyGenerationErrorDetails(null)
      }
      setCopyFieldErrors(prev => {
        if (!prev.primaryText) return prev
        const next = { ...prev }
        delete next.primaryText
        return next
      })
      setExportError(null)
    },
    [
      clearNavigationBlockerState,
      copyGenerationError,
      copyGenerationErrorDetails,
      updateActiveVariation
    ]
  )

  // Step 3 handlers
  const validateStep3 = useCallback((): boolean => {
    const { valid, errors } = validateConfigStep3({
      backgroundPrompt: editableCopy.backgroundPrompt,
      visualProvider,
      visualModel,
      negativePrompt,
      visualSeed
    })
    setVisualFieldErrors(errors)
    if (!valid) {
      const firstError = Object.values(errors)[0]
      setVisualGenerationError(firstError)
      return false
    }
    setVisualGenerationError(null)
    return true
  }, [editableCopy.backgroundPrompt, negativePrompt, visualModel, visualProvider, visualSeed])

  const handleBackgroundPromptChange = useCallback(
    (value: string) => {
      setBackgroundPrompt(value)
      setStaleVisualAcknowledged(false)
      clearNavigationBlockerState()
      if (visualGenerationError) {
        setVisualGenerationError(null)
      }
      if (copyGenerationError || copyGenerationErrorDetails) {
        setCopyGenerationError(null)
        setCopyGenerationErrorDetails(null)
      }
      setCopyFieldErrors(prev => {
        if (!prev.backgroundPrompt) return prev
        const next = { ...prev }
        delete next.backgroundPrompt
        return next
      })
      setVisualFieldErrors(prev => {
        if (!prev.backgroundPrompt) return prev
        const next = { ...prev }
        delete next.backgroundPrompt
        return next
      })
    },
    [
      clearNavigationBlockerState,
      copyGenerationError,
      copyGenerationErrorDetails,
      visualGenerationError
    ]
  )

  const handleVisualProviderChange = useCallback(
    (provider: VisualProvider) => {
      setVisualProvider(provider)
      setVisualModel(prevModel => {
        const capability = VISUAL_MODEL_CAPABILITIES[prevModel]
        if (capability && capability.provider === provider) {
          return prevModel
        }
        return getDefaultModelForProvider(provider)
      })
      clearNavigationBlockerState()
      if (visualGenerationError) {
        setVisualGenerationError(null)
      }
      setVisualFieldErrors(prev => {
        if (
          !prev.visualProvider &&
          !prev.visualModel &&
          !prev.negativePrompt &&
          !prev.visualSeed
        ) {
          return prev
        }
        const next = { ...prev }
        delete next.visualProvider
        delete next.visualModel
        delete next.negativePrompt
        delete next.visualSeed
        return next
      })
    },
    [clearNavigationBlockerState, visualGenerationError]
  )

  const handleVisualModelChange = useCallback(
    (model: SupportedVisualModel) => {
      setVisualProvider(getVisualProviderForModel(model))
      setVisualModel(model)
      if (
        navigationBlockerRef.current?.fieldKey === "visualModel" ||
        navigationBlockerRef.current?.fieldKey === "visualProvider"
      ) {
        clearNavigationBlockerState()
      }
      if (visualGenerationError) {
        setVisualGenerationError(null)
      }
      setVisualFieldErrors(prev => {
        if (!prev.visualModel && !prev.visualProvider) return prev
        const next = { ...prev }
        delete next.visualModel
        delete next.visualProvider
        return next
      })
    },
    [clearNavigationBlockerState, visualGenerationError]
  )

  const handleNegativePromptChange = useCallback(
    (value: string) => {
      setNegativePrompt(value)
      if (navigationBlockerRef.current?.fieldKey === "negativePrompt") {
        clearNavigationBlockerState()
      }
      if (visualGenerationError) {
        setVisualGenerationError(null)
      }
      setVisualFieldErrors(prev => {
        if (!prev.negativePrompt) return prev
        const next = { ...prev }
        delete next.negativePrompt
        return next
      })
    },
    [clearNavigationBlockerState, visualGenerationError]
  )

  const handleVisualSeedChange = useCallback(
    (value: string) => {
      setVisualSeed(value)
      if (navigationBlockerRef.current?.fieldKey === "visualSeed") {
        clearNavigationBlockerState()
      }
      if (visualGenerationError) {
        setVisualGenerationError(null)
      }
      setVisualFieldErrors(prev => {
        if (!prev.visualSeed) return prev
        const next = { ...prev }
        delete next.visualSeed
        return next
      })
    },
    [clearNavigationBlockerState, visualGenerationError]
  )

  const handleSelectBackground = useCallback(
    (id: string) => {
      const exists = generatedBackgrounds.some(bg => bg.id === id)
      if (!exists) return
      setSelectedBackgroundId(id)
      setStaleVisualAcknowledged(false)
      clearNavigationBlockerState()
      if (visualGenerationError) {
        setVisualGenerationError(null)
      }
    },
    [clearNavigationBlockerState, generatedBackgrounds, visualGenerationError]
  )

  const handleRevertPromptToSelected = useCallback(() => {
    if (!selectedBackground) return
    setBackgroundPrompt(selectedBackground.promptUsed)
    setStaleVisualAcknowledged(false)
    clearNavigationBlockerState()
    setVisualGenerationError(null)
    setVisualFieldErrors(prev => {
      if (!prev.backgroundPrompt) return prev
      const next = { ...prev }
      delete next.backgroundPrompt
      return next
    })
  }, [clearNavigationBlockerState, selectedBackground])

  const handleAcknowledgeStaleVisual = useCallback(
    (acknowledged: boolean) => {
      setStaleVisualAcknowledged(acknowledged)
      clearNavigationBlockerState()
      if (acknowledged && visualGenerationError) {
        setVisualGenerationError(null)
      }
    },
    [clearNavigationBlockerState, visualGenerationError]
  )

  const handleGenerateVisual = useCallback(
    async (workspaceId?: string): Promise<boolean> => {
      if (isGeneratingVisualRef.current) {
        return false
      }

      const validation = validateConfigStep3({
        backgroundPrompt: editableCopy.backgroundPrompt,
        visualProvider,
        visualModel,
        negativePrompt,
        visualSeed
      })
      setVisualFieldErrors(validation.errors)
      if (!validation.errors.backgroundPrompt) {
        setCopyFieldErrors(prev => {
          if (!prev.backgroundPrompt) return prev
          const next = { ...prev }
          delete next.backgroundPrompt
          return next
        })
      }
      if (!validation.valid) {
        const firstError = Object.values(validation.errors)[0]
        setVisualGenerationError(firstError)
        return false
      }

      const promptSnapshot = editableCopy.backgroundPrompt.trim()
      const formatSnapshot = config.format
      const providerSnapshot = visualProvider
      const modelSnapshot = visualModel
      const capability = VISUAL_MODEL_CAPABILITIES[modelSnapshot]
      const negativePromptSnapshot = capability?.supportsNegativePrompt
        ? negativePrompt.trim()
        : ""
      const seedSnapshot = capability?.supportsSeed
        ? validation.parsedSeed
        : undefined

      const seq = ++visualGenerationSeqRef.current
      isGeneratingVisualRef.current = true
      setIsGeneratingVisual(true)
      setVisualGenerationError(null)
      clearNavigationBlockerState()

      const controller =
        typeof AbortController !== "undefined" ? new AbortController() : null
      visualAbortControllerRef.current = controller
      let clientTimeoutId: ReturnType<typeof setTimeout> | null = null
      let clientTimedOut = false
      let abortListener: (() => void) | null = null

      try {
        const payload: Record<string, any> = {
          backgroundPrompt: promptSnapshot,
          format: formatSnapshot,
          model: modelSnapshot
        }

        if (providerSnapshot !== DEFAULT_VISUAL_PROVIDER) {
          payload.provider = providerSnapshot
        }
        if (negativePromptSnapshot) {
          payload.negativePrompt = negativePromptSnapshot
        }
        if (typeof seedSnapshot === "number") {
          payload.seed = seedSnapshot
        }
        if (workspaceId) {
          payload.workspaceId = workspaceId
        }

        const abortPromise =
          controller !== null
            ? new Promise<never>((_resolve, reject) => {
              abortListener = () => {
                const abortErr = new Error("The operation was aborted.")
                abortErr.name = "AbortError"
                reject(abortErr)
              }
              if (controller.signal.aborted) {
                abortListener()
                return
              }
              controller.signal.addEventListener("abort", abortListener, {
                once: true
              })
              clientTimeoutId = setTimeout(() => {
                clientTimedOut = true
                controller.abort()
              }, CLIENT_VISUAL_REQUEST_TIMEOUT_MS)
              visualTimeoutIdRef.current = clientTimeoutId
            })
            : null

        const fetchPromise = fetch("/api/adcraft/generate-visual", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          ...(controller ? { signal: controller.signal } : {})
        })

        const res = abortPromise
          ? await Promise.race([fetchPromise, abortPromise])
          : await fetchPromise

        if (seq !== visualGenerationSeqRef.current) {
          return false
        }

        let data: any = null
        try {
          const jsonPromise = res.json()
          data = abortPromise
            ? await Promise.race([jsonPromise, abortPromise])
            : await jsonPromise
        } catch (jsonErr: any) {
          if (clientTimedOut || jsonErr?.name === "AbortError") {
            throw jsonErr
          }
          data = null
        }

        if (seq !== visualGenerationSeqRef.current) {
          return false
        }

        if (!res.ok || !data?.success) {
          const rawErrMsg =
            (typeof data?.message === "string" && data.message.trim()) ||
            (typeof data?.error === "string" && data.error.trim()) ||
            `Visual generation failed (${res.status})`
          setVisualGenerationError(
            sanitizeClientErrorMessage(
              rawErrMsg,
              `Visual generation failed (${res.status})`
            )
          )
          return false
        }

        const image: GeneratedAdVisual | undefined = data?.data?.image
        if (
          !image ||
          typeof image.base64 !== "string" ||
          !image.base64.trim() ||
          !isValidRasterImageDataUrl(image.dataUrl)
        ) {
          setVisualGenerationError(
            "Received an unexpected image response from the visual generation service. Please try again."
          )
          return false
        }

        const formatInfo = data?.data?.format
        const metadataInfo = data?.data?.metadata
        const formatFallback = AD_FORMATS[formatSnapshot]
        const resolvedProviderUsed: VisualProvider =
          metadataInfo?.provider === "cloudflare" ||
            metadataInfo?.provider === "stability"
            ? metadataInfo.provider
            : providerSnapshot

        const newItem: GeneratedBackgroundItem = {
          id: `bg-${Date.now()}-${seq}`,
          visual: image,
          promptUsed: promptSnapshot,
          negativePromptUsed: negativePromptSnapshot,
          formatUsed: formatSnapshot,
          providerUsed: resolvedProviderUsed,
          modelUsed:
            (metadataInfo?.model as SupportedVisualModel) || modelSnapshot,
          width:
            typeof formatInfo?.width === "number"
              ? formatInfo.width
              : formatFallback.width,
          height:
            typeof formatInfo?.height === "number"
              ? formatInfo.height
              : formatFallback.height,
          aspectRatio:
            typeof formatInfo?.aspectRatio === "string"
              ? formatInfo.aspectRatio
              : formatFallback.aspectRatio,
          stabilityAspectRatio:
            typeof formatInfo?.stabilityAspectRatio === "string"
              ? formatInfo.stabilityAspectRatio
              : image.aspectRatio,
          generatedAt:
            typeof metadataInfo?.generatedAt === "string"
              ? metadataInfo.generatedAt
              : new Date().toISOString()
        }

        setGeneratedBackgrounds(prev =>
          [newItem, ...prev].slice(0, MAX_BACKGROUND_HISTORY)
        )
        setSelectedBackgroundId(newItem.id)
        setStaleVisualAcknowledged(false)
        setVisualGenerationError(null)
        return true
      } catch (err: any) {
        if (seq !== visualGenerationSeqRef.current) {
          return false
        }
        if (clientTimedOut) {
          const timeoutSeconds = Math.max(
            1,
            Math.round(CLIENT_VISUAL_REQUEST_TIMEOUT_MS / 1000)
          )
          setVisualGenerationError(
            `Background visual generation timed out after ${timeoutSeconds} seconds waiting for the server response. Please try again.`
          )
          return false
        }
        if (err?.name === "AbortError") {
          setVisualGenerationError("Background generation was cancelled.")
          return false
        }
        const msg = sanitizeClientErrorMessage(
          err?.message,
          "Network error while generating background visual"
        )
        setVisualGenerationError(msg)
        return false
      } finally {
        if (clientTimeoutId !== null) {
          clearTimeout(clientTimeoutId)
          if (visualTimeoutIdRef.current === clientTimeoutId) {
            visualTimeoutIdRef.current = null
          }
        }
        if (controller !== null && abortListener !== null) {
          controller.signal.removeEventListener("abort", abortListener)
        }
        if (visualAbortControllerRef.current === controller) {
          visualAbortControllerRef.current = null
        }
        if (seq === visualGenerationSeqRef.current) {
          isGeneratingVisualRef.current = false
          setIsGeneratingVisual(false)
        }
      }
    },
    [
      clearNavigationBlockerState,
      config.format,
      editableCopy.backgroundPrompt,
      negativePrompt,
      visualModel,
      visualProvider,
      visualSeed
    ]
  )

  // Step 4 Multi-Variation Composition Editing & Export handlers
  const handleCompositionStyleChange = useCallback(
    <K extends keyof AdCompositionStyling>(
      field: K,
      value: AdCompositionStyling[K]
    ) => {
      isCompositionCustomizedRef.current = true
      updateActiveVariation(prev => ({
        ...prev,
        styling: {
          ...prev.styling,
          [field]: value
        }
      }))
      setExportError(null)
    },
    [updateActiveVariation]
  )

  const handleCompositionStylePatch = useCallback(
    (patch: Partial<AdCompositionStyling>) => {
      isCompositionCustomizedRef.current = true
      updateActiveVariation(prev => ({
        ...prev,
        styling: {
          ...prev.styling,
          ...patch
        }
      }))
      setExportError(null)
    },
    [updateActiveVariation]
  )

  const handleEditableBadgeTextChange = useCallback(
    (value: string) => {
      updateActiveVariation(prev => ({
        ...prev,
        badgeText: value,
        badgeCustomized: true
      }))
      setExportError(null)
    },
    [updateActiveVariation]
  )

  const handleRestoreCopyFromGenerated = useCallback(() => {
    const orig = generatedCopyRef.current
    updateActiveVariation(prev => ({
      ...prev,
      headline: orig ? orig.headline : prev.initialSnapshot.headline,
      primaryText: orig ? orig.primaryText : prev.initialSnapshot.primaryText,
      description: orig ? orig.description : prev.initialSnapshot.description,
      callToAction: orig
        ? orig.callToAction
        : prev.initialSnapshot.callToAction,
      badgeText: orig ? deriveBadgeTextFromConfig(config) : prev.initialSnapshot.badgeText,
      badgeCustomized: orig ? false : prev.initialSnapshot.badgeCustomized,
      styling: {
        ...prev.styling,
        showBadge: orig ? true : prev.initialSnapshot.styling.showBadge,
        showDescription: orig
          ? true
          : prev.initialSnapshot.styling.showDescription
      }
    }))
    clearCopyErrorState()
    setExportError(null)
  }, [clearCopyErrorState, config, updateActiveVariation])

  const handleResetCompositionStyling = useCallback(() => {
    isCompositionCustomizedRef.current = false
    updateActiveVariation(prev => ({
      ...prev,
      styling:
        prev.preset !== "custom"
          ? { ...prev.initialSnapshot.styling }
          : resolveInitialCompositionStyling(generatedCopyRef.current)
    }))
    setExportError(null)
  }, [updateActiveVariation])

  const handleSelectVariation = useCallback((variationId: string) => {
    const exists = variationsRef.current.some(v => v.id === variationId)
    if (!exists) return
    activeVariationIdRef.current = variationId
    setActiveVariationId(variationId)
    setExportError(null)
    clearCopyErrorState()
  }, [clearCopyErrorState])

  const handleGeneratePresetVariations = useCallback(() => {
    const baseCurrent =
      variationsRef.current.find(v => v.id === activeVariationIdRef.current) ||
      variationsRef.current[0]
    const presets = buildFourPresetVariations({
      config,
      generatedCopy: generatedCopyRef.current,
      baseEditableCopy: {
        headline: baseCurrent?.headline || "",
        primaryText: baseCurrent?.primaryText || "",
        description: baseCurrent?.description || "",
        callToAction: baseCurrent?.callToAction || ""
      },
      generatedBackgrounds,
      selectedBackgroundId,
      idPrefix: `var-${++variationSeqRef.current}`
    })
    variationsRef.current = presets
    activeVariationIdRef.current = presets[0].id
    setVariations(presets)
    setActiveVariationId(presets[0].id)
    setLastBatchExportSummary(null)
    setExportError(null)
  }, [config, generatedBackgrounds, selectedBackgroundId])

  const handleAddVariation = useCallback(
    (mode: AdVariationPresetKey | "duplicate" = "duplicate"): string | null => {
      if (variationsRef.current.length >= MAX_AD_VARIATIONS) {
        return null
      }
      const nextNum = ++variationSeqRef.current
      const newId = `var-${nextNum}`
      const active =
        variationsRef.current.find(v => v.id === activeVariationIdRef.current) ||
        variationsRef.current[0]

      let created: AdVariation
      if (mode === "duplicate" && active) {
        const snapshot = {
          headline: active.headline,
          primaryText: active.primaryText,
          description: active.description,
          callToAction: active.callToAction,
          badgeText: resolveVariationBadgeText(active, config),
          badgeCustomized: Boolean(active.badgeCustomized),
          styling: { ...active.styling }
        }
        created = {
          id: newId,
          name: `${active.name.slice(0, 50)} Copy`,
          preset: active.preset,
          headline: snapshot.headline,
          primaryText: snapshot.primaryText,
          description: snapshot.description,
          callToAction: snapshot.callToAction,
          badgeText: snapshot.badgeText,
          badgeCustomized: snapshot.badgeCustomized,
          styling: { ...snapshot.styling },
          backgroundId: active.backgroundId ?? null,
          initialSnapshot: snapshot,
          lastExportResult: null
        }
      } else {
        const presetKey: AdVariationPresetKey =
          mode === "duplicate" ? "custom" : mode
        created = createAdVariation({
          id: newId,
          name:
            presetKey === "custom"
              ? `Variation ${variationsRef.current.length + 1}`
              : `Variation ${variationsRef.current.length + 1} — ${presetKey.charAt(0).toUpperCase()}${presetKey.slice(1)}`,
          preset: presetKey,
          config,
          generatedCopy: generatedCopyRef.current,
          baseEditableCopy: {
            headline: active?.headline || "",
            primaryText: active?.primaryText || "",
            description: active?.description || "",
            callToAction: active?.callToAction || ""
          },
          backgroundId: active?.backgroundId ?? selectedBackgroundId
        })
      }

      variationsRef.current = [...variationsRef.current, created]
      activeVariationIdRef.current = created.id
      setVariations(prev => [...prev, created])
      setActiveVariationId(created.id)
      setExportError(null)
      return created.id
    },
    [config, selectedBackgroundId]
  )

  const handleRenameVariation = useCallback(
    (variationId: string, name: string): boolean => {
      const trimmed = name.trim().slice(0, 60)
      if (!trimmed) return false
      setVariations(prev =>
        prev.map(v => (v.id === variationId ? { ...v, name: trimmed } : v))
      )
      return true
    },
    []
  )

  const handleDeleteVariation = useCallback(
    (variationId: string): boolean => {
      const current = variationsRef.current
      if (current.length <= 1) {
        return false
      }
      const idx = current.findIndex(v => v.id === variationId)
      if (idx === -1) return false
      const remaining = current.filter(v => v.id !== variationId)
      variationsRef.current = remaining
      setVariations(remaining)
      if (activeVariationIdRef.current === variationId) {
        const fallbackIdx = Math.min(idx, remaining.length - 1)
        const nextActiveId = remaining[fallbackIdx].id
        activeVariationIdRef.current = nextActiveId
        setActiveVariationId(nextActiveId)
      }
      setExportError(null)
      return true
    },
    []
  )

  const handleRestoreVariation = useCallback((variationId: string) => {
    setVariations(prev =>
      prev.map(v => {
        if (v.id !== variationId) return v
        return {
          ...v,
          headline: v.initialSnapshot.headline,
          primaryText: v.initialSnapshot.primaryText,
          description: v.initialSnapshot.description,
          callToAction: v.initialSnapshot.callToAction,
          badgeText: v.initialSnapshot.badgeText,
          badgeCustomized: Boolean(v.initialSnapshot.badgeCustomized),
          styling: { ...v.initialSnapshot.styling }
        }
      })
    )
    setExportError(null)
  }, [])

  const handleVariationBackgroundChange = useCallback(
    (variationId: string, backgroundId: string | null) => {
      setVariations(prev =>
        prev.map(v => (v.id === variationId ? { ...v, backgroundId } : v))
      )
      setExportError(null)
    },
    []
  )

  const handleExportFormatChange = useCallback((format: AdExportFormat) => {
    setExportFormat(format)
    setExportError(null)
  }, [])

  const handleExportQualityChange = useCallback((quality: number) => {
    const clamped = Math.min(1, Math.max(0.1, Number(quality) || DEFAULT_EXPORT_QUALITY))
    setExportQuality(clamped)
    setExportError(null)
  }, [])

  const exportSingleVariation = useCallback(
    async (
      targetVariation: AdVariation,
      useVariationSlug: boolean,
      callerSeq: number,
      usedFileNames?: Set<string>
    ): Promise<
      | { success: true; result: LastExportResult }
      | { success: false; error: string; cancelled?: boolean }
    > => {
      const built = buildVariationCompositionInput({
        variation: targetVariation,
        config,
        backgroundPrompt,
        productImage,
        logoImage,
        generatedBackgrounds,
        selectedBackground,
        outputFormat: exportFormat,
        quality: exportQuality
      })

      if (!built.input) {
        return {
          success: false,
          error: built.error || "Advertisement composition is incomplete."
        }
      }

      let objectUrl: string | null = null
      try {
        const output = await renderAdComposition(built.input)
        if (callerSeq !== exportSeqRef.current || !isMountedRef.current) {
          return {
            success: false,
            error: "Export was cancelled.",
            cancelled: true
          }
        }
        if (!output?.blob || output.blob.size <= 0) {
          return {
            success: false,
            error:
              "Rendered advertisement produced an empty file. Please try again."
          }
        }

        const rawFileName = buildAdExportFileName(
          config.productName,
          output.format,
          output.dimensions,
          exportFormat,
          useVariationSlug ? targetVariation.name : undefined,
          useVariationSlug ? targetVariation.id : undefined
        )
        const fileName = usedFileNames
          ? deduplicateExportFileName(rawFileName, usedFileNames)
          : rawFileName

        if (
          typeof document !== "undefined" &&
          typeof URL !== "undefined" &&
          typeof URL.createObjectURL === "function"
        ) {
          objectUrl = URL.createObjectURL(output.blob)
          const anchor = document.createElement("a")
          anchor.href = objectUrl
          anchor.download = fileName
          anchor.style.display = "none"
          document.body.appendChild(anchor)
          try {
            anchor.click()
          } finally {
            if (anchor.parentNode) {
              anchor.parentNode.removeChild(anchor)
            }
          }
        }

        const result: LastExportResult = {
          format: exportFormat,
          mimeType: output.mimeType,
          dimensions: output.dimensions,
          byteSize: output.blob.size,
          fileName,
          exportedAt: output.renderedAt
        }

        return { success: true, result }
      } catch (err: any) {
        if (callerSeq !== exportSeqRef.current || !isMountedRef.current) {
          return {
            success: false,
            error: "Export was cancelled.",
            cancelled: true
          }
        }
        const message =
          typeof err?.message === "string" && err.message.trim()
            ? err.message.trim()
            : "Failed to render and export advertisement. Please review your text and assets."
        return { success: false, error: message }
      } finally {
        if (objectUrl && typeof URL.revokeObjectURL === "function") {
          const urlToRevoke = objectUrl
          if (callerSeq !== exportSeqRef.current || !isMountedRef.current) {
            try {
              URL.revokeObjectURL(urlToRevoke)
            } catch {
              // Ignore revocation errors during cleanup
            }
          } else {
            const revokeFn = () => {
              URL.revokeObjectURL(urlToRevoke)
            }
            const timerId = setTimeout(() => {
              pendingRevokeTimersRef.current.delete(timerId)
              revokeFn()
            }, 1000)
            pendingRevokeTimersRef.current.set(timerId, revokeFn)
          }
        }
      }
    },
    [
      backgroundPrompt,
      config,
      exportFormat,
      exportQuality,
      generatedBackgrounds,
      logoImage,
      productImage,
      selectedBackground
    ]
  )

  const handleExportAd = useCallback(
    async (targetVariationId?: string): Promise<boolean> => {
      if (isExportingRef.current) {
        return false
      }
      if (isGeneratingCopyRef.current || isGeneratingVisualRef.current) {
        setExportError(
          "Wait for active AI generation to finish before exporting."
        )
        return false
      }

      const list = variationsRef.current
      const lookupId =
        typeof targetVariationId === "string" && targetVariationId
          ? targetVariationId
          : activeVariationIdRef.current
      const targetIndex = list.findIndex(v => v.id === lookupId)
      const resolvedIndex = targetIndex >= 0 ? targetIndex : 0
      const targetVariation = list[resolvedIndex]
      if (!targetVariation) {
        setExportError("No advertisement variation selected.")
        return false
      }

      const usedFileNames = new Set<string>()
      if (list.length > 1) {
        const formatDimensions = AD_FORMATS[config.format]
        for (let i = 0; i < list.length; i++) {
          const sibling = list[i]
          if (sibling.id === targetVariation.id) continue
          if (sibling.lastExportResult?.fileName) {
            usedFileNames.add(sibling.lastExportResult.fileName.toLowerCase())
          }
          if (i < resolvedIndex) {
            const siblingRawName = buildAdExportFileName(
              config.productName,
              config.format,
              formatDimensions,
              exportFormat,
              sibling.name,
              sibling.id
            )
            deduplicateExportFileName(siblingRawName, usedFileNames)
          }
        }
      }

      const seq = ++exportSeqRef.current
      isExportingRef.current = true
      setIsExporting(true)
      setExportError(null)

      try {
        const outcome = await exportSingleVariation(
          targetVariation,
          list.length > 1,
          seq,
          usedFileNames
        )
        if (seq !== exportSeqRef.current || !isMountedRef.current) {
          return false
        }

        if (!outcome.success) {
          setExportError(outcome.error)
          return false
        }

        setVariations(prev =>
          prev.map(v =>
            v.id === targetVariation.id
              ? { ...v, lastExportResult: outcome.result }
              : v
          )
        )
        return true
      } finally {
        if (seq === exportSeqRef.current) {
          isExportingRef.current = false
          if (isMountedRef.current) {
            setIsExporting(false)
          }
        }
      }
    },
    [config.format, config.productName, exportFormat, exportSingleVariation]
  )

  const handleExportAllVariations = useCallback(async (): Promise<boolean> => {
    if (isExportingRef.current) {
      return false
    }
    if (isGeneratingCopyRef.current || isGeneratingVisualRef.current) {
      setExportError(
        "Wait for active AI generation to finish before exporting."
      )
      return false
    }

    const list = [...variationsRef.current]
    if (list.length === 0) {
      return false
    }

    const seq = ++exportSeqRef.current
    isExportingRef.current = true
    setIsExporting(true)
    setExportError(null)

    const results: BatchExportSummary["results"] = []
    const exportMap = new Map<string, LastExportResult>()
    const usedFileNames = new Set<string>()

    try {
      for (const variation of list) {
        if (seq !== exportSeqRef.current || !isMountedRef.current) {
          return false
        }
        const outcome = await exportSingleVariation(
          variation,
          true,
          seq,
          usedFileNames
        )
        if (seq !== exportSeqRef.current || !isMountedRef.current) {
          return false
        }

        if (outcome.success) {
          exportMap.set(variation.id, outcome.result)
          results.push({
            variationId: variation.id,
            variationName: variation.name,
            success: true,
            fileName: outcome.result.fileName
          })
        } else {
          results.push({
            variationId: variation.id,
            variationName: variation.name,
            success: false,
            error: outcome.error
          })
        }
      }

      if (seq !== exportSeqRef.current || !isMountedRef.current) {
        return false
      }

      if (exportMap.size > 0) {
        setVariations(prev =>
          prev.map(v => {
            const exported = exportMap.get(v.id)
            return exported ? { ...v, lastExportResult: exported } : v
          })
        )
      }

      const exportedCount = results.filter(r => r.success).length
      const failedCount = results.length - exportedCount
      setLastBatchExportSummary({
        exportedCount,
        failedCount,
        results,
        exportedAt: new Date().toISOString()
      })

      if (failedCount > 0) {
        const firstErr = results.find(r => !r.success)
        setExportError(
          `${failedCount} variation(s) failed to export${firstErr?.error ? `: ${firstErr.variationName} — ${firstErr.error}` : "."}`
        )
        return false
      }

      return true
    } finally {
      if (seq === exportSeqRef.current) {
        isExportingRef.current = false
        if (isMountedRef.current) {
          setIsExporting(false)
        }
      }
    }
  }, [exportSingleVariation])

  const handleNextStep = useCallback((): boolean => {
    if (currentStep === 1) {
      const res1 = validateConfigStep1(config)
      applyStep1ValidationErrors(res1.errors)
      if (!res1.valid) {
        const firstEntry = Object.entries(res1.errors)[0]
        const msg = firstEntry?.[1] || "Please fix required Step 1 fields."
        applyNavigationBlocker({
          owningStep: 1,
          fieldKey: firstEntry?.[0],
          message: msg,
          source: "navigation"
        })
        return false
      }
      clearNavigationBlockerState()
      setCurrentStep(2)
      return true
    }

    if (currentStep === 2) {
      // Check Step 1 prerequisites first so inactive Step 1 blockers take precedence over stale/empty Step 2
      const res1 = validateConfigStep1(config)
      applyStep1ValidationErrors(res1.errors)
      if (!res1.valid) {
        const firstEntry = Object.entries(res1.errors)[0]
        const msg = firstEntry?.[1] || "Please fix required Step 1 fields."
        clearCopyErrorState()
        applyNavigationBlocker({
          owningStep: 1,
          fieldKey: firstEntry?.[0],
          message: msg,
          source: "navigation"
        })
        return false
      }
      // Must have generated copy and pass validation to advance to Step 3
      if (!generatedCopy) {
        const msg = "Please generate ad copy before proceeding to background generation."
        clearCopyErrorState()
        setCopyGenerationError(msg)
        applyNavigationBlocker({
          owningStep: 2,
          message: msg,
          source: "navigation"
        })
        return false
      }
      const res2 = validateConfigStep2(editableCopy)
      setCopyFieldErrors(res2.errors)
      if (!res2.valid) {
        const firstEntry = Object.entries(res2.errors)[0]
        const msg = firstEntry?.[1]
        setCopyGenerationError(msg)
        setCopyGenerationErrorDetails(null)
        applyNavigationBlocker({
          owningStep: 2,
          fieldKey: firstEntry?.[0],
          message: msg,
          source: "navigation"
        })
        return false
      }
      clearCopyErrorState()
      clearNavigationBlockerState()
      setCurrentStep(3)
      return true
    }

    if (currentStep === 3) {
      if (isGeneratingVisualRef.current) {
        applyNavigationBlocker({
          owningStep: 3,
          message: "Please wait for background generation to finish before continuing.",
          source: "navigation"
        })
        return false
      }
      const res1 = validateConfigStep1(config)
      applyStep1ValidationErrors(res1.errors)
      if (!res1.valid) {
        const firstEntry = Object.entries(res1.errors)[0]
        const msg = firstEntry?.[1] || "Please fix required Step 1 fields."
        setVisualFieldErrors({})
        setVisualGenerationError(null)
        applyNavigationBlocker({
          owningStep: 1,
          fieldKey: firstEntry?.[0],
          message: msg,
          source: "navigation"
        })
        return false
      }
      if (!generatedCopy) {
        const msg = "Please generate ad copy before proceeding to composition."
        setCopyFieldErrors({})
        setCopyGenerationError(msg)
        setCopyGenerationErrorDetails(null)
        setVisualFieldErrors({})
        setVisualGenerationError(null)
        applyNavigationBlocker({
          owningStep: 2,
          message: msg,
          source: "navigation"
        })
        return false
      }
      const res3 = validateConfigStep3({
        backgroundPrompt: editableCopy.backgroundPrompt,
        visualProvider,
        visualModel,
        negativePrompt,
        visualSeed
      })
      setVisualFieldErrors(res3.errors)
      if (!res3.valid) {
        const firstEntry = Object.entries(res3.errors)[0]
        const msg = firstEntry?.[1]
        setVisualGenerationError(msg)
        applyNavigationBlocker({
          owningStep: 3,
          fieldKey: firstEntry?.[0],
          message: msg,
          source: "navigation"
        })
        return false
      }
      const res2 = validateConfigStep2(editableCopy)
      if (!res2.valid) {
        applyStep2NavigationFailure(res2.errors, {
          clearVisualErrorWhenStep2Owned: true
        })
        return false
      }
      clearCopyErrorState()
      if (!selectedBackground) {
        const msg = "Please generate a background image before proceeding to composition."
        setVisualGenerationError(msg)
        applyNavigationBlocker({
          owningStep: 3,
          message: msg,
          source: "navigation"
        })
        return false
      }
      if ((isVisualPromptStale || isVisualFormatStale) && !staleVisualAcknowledged) {
        const reasons: string[] = []
        if (isVisualPromptStale) reasons.push("background prompt")
        if (isVisualFormatStale) reasons.push("creative format")
        const msg = `The ${reasons.join(" and ")} changed since this background was generated. Regenerate the background, revert the prompt, or confirm keeping the selected background.`
        setVisualGenerationError(msg)
        applyNavigationBlocker({
          owningStep: 3,
          message: msg,
          source: "navigation"
        })
        return false
      }
      clearCopyErrorState()
      setVisualGenerationError(null)
      clearNavigationBlockerState()
      setCurrentStep(4)
      return true
    }

    if (currentStep < 4) {
      clearNavigationBlockerState()
      setCurrentStep(prev => prev + 1)
      return true
    }

    return true
  }, [
    applyNavigationBlocker,
    applyStep1ValidationErrors,
    applyStep2NavigationFailure,
    clearCopyErrorState,
    clearNavigationBlockerState,
    config,
    currentStep,
    editableCopy,
    generatedCopy,
    isVisualFormatStale,
    isVisualPromptStale,
    negativePrompt,
    selectedBackground,
    staleVisualAcknowledged,
    visualModel,
    visualProvider,
    visualSeed
  ])

  const handlePrevStep = useCallback(() => {
    clearNavigationBlockerState()
    if (currentStep > 1) {
      setCurrentStep(prev => prev - 1)
    }
  }, [clearNavigationBlockerState, currentStep])

  const goToStep = useCallback(
    (step: number): boolean => {
      if (step === 1) {
        clearNavigationBlockerState()
        setCurrentStep(1)
        return true
      }

      if (step === 2) {
        const res1 = validateConfigStep1(config)
        applyStep1ValidationErrors(res1.errors)
        if (!res1.valid) {
          const firstEntry = Object.entries(res1.errors)[0]
          const msg = firstEntry?.[1] || "Please fix required Step 1 fields."
          if (currentStep === 2) {
            clearCopyErrorState()
          } else if (currentStep === 3) {
            setVisualFieldErrors({})
            setVisualGenerationError(null)
          }
          applyNavigationBlocker({
            owningStep: 1,
            fieldKey: firstEntry?.[0],
            message: msg,
            source: "navigation"
          })
          return false
        }
        clearNavigationBlockerState()
        setCurrentStep(2)
        return true
      }

      if (step === 3) {
        const res1 = validateConfigStep1(config)
        applyStep1ValidationErrors(res1.errors)
        if (!res1.valid) {
          const firstEntry = Object.entries(res1.errors)[0]
          const msg = firstEntry?.[1] || "Please fix required Step 1 fields."
          if (currentStep === 2) {
            clearCopyErrorState()
          } else if (currentStep === 3) {
            setVisualFieldErrors({})
            setVisualGenerationError(null)
          }
          applyNavigationBlocker({
            owningStep: 1,
            fieldKey: firstEntry?.[0],
            message: msg,
            source: "navigation"
          })
          return false
        }
        if (!generatedCopy) {
          const msg = "Please generate ad copy before proceeding."
          setCopyFieldErrors({})
          setCopyGenerationError(msg)
          setCopyGenerationErrorDetails(null)
          if (currentStep === 3) {
            setVisualFieldErrors({})
            setVisualGenerationError(null)
          }
          applyNavigationBlocker({
            owningStep: 2,
            message: msg,
            source: "navigation"
          })
          return false
        }
        const res2 = validateConfigStep2(editableCopy)
        setCopyFieldErrors(res2.errors)
        if (!res2.valid) {
          const firstEntry = Object.entries(res2.errors)[0]
          const firstFieldKey = firstEntry?.[0]
          const msg = firstEntry?.[1]
          setCopyGenerationError(msg)
          setCopyGenerationErrorDetails(null)
          if (res2.errors.backgroundPrompt) {
            setVisualFieldErrors(prev => ({
              ...prev,
              backgroundPrompt: res2.errors.backgroundPrompt
            }))
          }
          applyNavigationBlocker({
            owningStep:
              currentStep === 3 && firstFieldKey === "backgroundPrompt"
                ? 3
                : 2,
            fieldKey: firstFieldKey,
            message: msg,
            source: "navigation"
          })
          return false
        }
        clearCopyErrorState()
        clearNavigationBlockerState()
        setCurrentStep(3)
        return true
      }

      if (step === 4) {
        if (isGeneratingVisualRef.current) {
          if (currentStep === 2) {
            clearCopyErrorState()
          }
          applyNavigationBlocker({
            owningStep: 3,
            message: "Please wait for background generation to finish before continuing.",
            source: "navigation"
          })
          return false
        }
        const res1 = validateConfigStep1(config)
        applyStep1ValidationErrors(res1.errors)
        if (!res1.valid) {
          const firstEntry = Object.entries(res1.errors)[0]
          const msg = firstEntry?.[1] || "Please fix required Step 1 fields."
          if (currentStep === 2) {
            clearCopyErrorState()
          } else if (currentStep === 3) {
            setVisualFieldErrors({})
            setVisualGenerationError(null)
          }
          applyNavigationBlocker({
            owningStep: 1,
            fieldKey: firstEntry?.[0],
            message: msg,
            source: "navigation"
          })
          return false
        }
        if (!generatedCopy) {
          const msg = "Please generate ad copy before proceeding."
          setCopyFieldErrors({})
          setCopyGenerationError(msg)
          setCopyGenerationErrorDetails(null)
          if (currentStep === 3) {
            setVisualFieldErrors({})
            setVisualGenerationError(null)
          }
          applyNavigationBlocker({
            owningStep: 2,
            message: msg,
            source: "navigation"
          })
          return false
        }
        if (currentStep !== 3) {
          const res2First = validateConfigStep2(editableCopy)
          setCopyFieldErrors(res2First.errors)
          if (!res2First.valid) {
            const firstEntry = Object.entries(res2First.errors)[0]
            const msg = firstEntry?.[1]
            setCopyGenerationError(msg)
            setCopyGenerationErrorDetails(null)
            setVisualFieldErrors({})
            applyNavigationBlocker({
              owningStep: 2,
              fieldKey: firstEntry?.[0],
              message: msg,
              source: "navigation"
            })
            return false
          }
          clearCopyErrorState()
        }
        const res3 = validateConfigStep3({
          backgroundPrompt: editableCopy.backgroundPrompt,
          visualProvider,
          visualModel,
          negativePrompt,
          visualSeed
        })
        setVisualFieldErrors(res3.errors)
        if (!res3.valid) {
          const firstEntry = Object.entries(res3.errors)[0]
          const firstFieldKey = firstEntry?.[0]
          const msg = firstEntry?.[1]
          setVisualGenerationError(msg)
          applyNavigationBlocker({
            owningStep:
              currentStep !== 3 && firstFieldKey === "backgroundPrompt"
                ? 2
                : 3,
            fieldKey: firstFieldKey,
            message: msg,
            source: "navigation"
          })
          return false
        }
        const res2 = validateConfigStep2(editableCopy)
        if (!res2.valid) {
          applyStep2NavigationFailure(res2.errors, {
            clearVisualErrorWhenStep2Owned: currentStep === 3
          })
          return false
        }
        clearCopyErrorState()
        if (!selectedBackground) {
          const msg = "Please generate a background image before proceeding to composition."
          setVisualGenerationError(msg)
          applyNavigationBlocker({
            owningStep: 3,
            message: msg,
            source: "navigation"
          })
          return false
        }
        if ((isVisualPromptStale || isVisualFormatStale) && !staleVisualAcknowledged) {
          const msg =
            "The background prompt or creative format changed since this background was generated. Regenerate, revert, or confirm keeping the selected background."
          setVisualGenerationError(msg)
          applyNavigationBlocker({
            owningStep: 3,
            message: msg,
            source: "navigation"
          })
          return false
        }
        clearCopyErrorState()
        setVisualGenerationError(null)
        clearNavigationBlockerState()
        setCurrentStep(4)
        return true
      }

      return false
    },
    [
      applyNavigationBlocker,
      applyStep1ValidationErrors,
      applyStep2NavigationFailure,
      clearCopyErrorState,
      clearNavigationBlockerState,
      config,
      currentStep,
      editableCopy,
      generatedCopy,
      isVisualFormatStale,
      isVisualPromptStale,
      negativePrompt,
      selectedBackground,
      staleVisualAcknowledged,
      visualModel,
      visualProvider,
      visualSeed
    ]
  )

  const reset = useCallback(() => {
    productSelectionSeqRef.current++
    logoSelectionSeqRef.current++
    copyGenerationSeqRef.current++
    visualGenerationSeqRef.current++
    exportSeqRef.current++
    isGeneratingCopyRef.current = false
    isGeneratingVisualRef.current = false
    isExportingRef.current = false
    isCompositionCustomizedRef.current = false
    generatedCopyRef.current = null
    variationSeqRef.current = 1
    clearPendingCopyRequest()
    clearPendingVisualRequest()
    flushPendingRevokeTimers()
    const initialVariation = createAdVariation({
      id: "var-1",
      name: "Variation 1 — Primary",
      preset: "custom",
      config: initialStudioConfig,
      generatedCopy: null,
      baseEditableCopy: initialEditableCopy,
      badgeCustomized: false,
      backgroundId: null,
      overrideStyling: DEFAULT_COMPOSITION_STYLING,
      preserveEmptyCopy: true
    })
    variationsRef.current = [initialVariation]
    activeVariationIdRef.current = "var-1"
    setCurrentStep(1)
    setConfig(initialStudioConfig)
    setProductImage(initialAsset)
    setLogoImage(initialAsset)
    setValidationErrors({})
    clearNavigationBlockerState()
    setCopyProvider(resolvedDefaultCopyProvider)
    setCopyModel(resolvedDefaultCopyModel)
    setGeneratedCopy(null)
    setGeneratedCopyMeta(null)
    setBackgroundPrompt(initialEditableCopy.backgroundPrompt)
    setIsGeneratingCopy(false)
    clearCopyErrorState()
    setIsCopyStale(false)
    setVisualProvider(DEFAULT_VISUAL_PROVIDER)
    setVisualModel(DEFAULT_VISUAL_MODEL)
    setNegativePrompt("")
    setVisualSeed("")
    setGeneratedBackgrounds([])
    setSelectedBackgroundId(null)
    setIsGeneratingVisual(false)
    setVisualGenerationError(null)
    setVisualFieldErrors({})
    setStaleVisualAcknowledged(false)
    setVariations([initialVariation])
    setActiveVariationId("var-1")
    setExportFormat(DEFAULT_EXPORT_FORMAT)
    setExportQuality(DEFAULT_EXPORT_QUALITY)
    setIsExporting(false)
    setExportError(null)
    setLastBatchExportSummary(null)
  }, [
    clearCopyErrorState,
    clearNavigationBlockerState,
    clearPendingCopyRequest,
    clearPendingVisualRequest,
    flushPendingRevokeTimers,
    resolvedDefaultCopyModel,
    resolvedDefaultCopyProvider
  ])

  return {
    currentStep,
    config,
    productImage,
    logoImage,
    validationErrors,
    navigationError,
    navigationBlocker,
    // Step 2 copy generation state
    copyProvider,
    copyModel,
    generatedCopy,
    generatedCopyMeta,
    editableCopy,
    isGeneratingCopy,
    copyGenerationError,
    copyGenerationErrorDetails,
    copyFieldErrors,
    isCopyStale,
    // Step 3 visual generation state
    visualProvider,
    visualModel,
    negativePrompt,
    visualSeed,
    generatedBackgrounds,
    selectedBackgroundId,
    selectedBackground,
    generatedVisual,
    isGeneratingVisual,
    visualGenerationError,
    visualFieldErrors,
    isVisualPromptStale,
    isVisualFormatStale,
    isVisualStale,
    staleVisualAcknowledged,
    // Step 4 multi-variation composition editing & export state
    variations,
    activeVariationId: activeVariation.id,
    activeVariation,
    activeVariationBackground,
    compositionStyling,
    editableBadgeText,
    isBadgeCustomized,
    compositionInput: compositionState.input,
    compositionInputError: compositionState.error,
    exportFormat,
    exportQuality,
    isExporting,
    exportError,
    lastExportResult,
    lastBatchExportSummary,
    // Step 1 handlers
    handleConfigChange,
    handleProductImageSelect,
    handleProductImageRemove,
    handleLogoImageSelect,
    handleLogoImageRemove,
    validateStep1,
    // Step 2 handlers
    handleCopyProviderChange,
    handleCopyModelChange,
    handleGenerateCopy,
    handleCopyFieldChange,
    handleSelectHeadlineAlternative,
    handleSelectCopyAlternative,
    validateStep2,
    // Step 3 handlers
    handleGenerateVisual,
    handleBackgroundPromptChange,
    handleVisualProviderChange,
    handleVisualModelChange,
    handleNegativePromptChange,
    handleVisualSeedChange,
    handleSelectBackground,
    handleRevertPromptToSelected,
    handleAcknowledgeStaleVisual,
    validateStep3,
    // Step 4 variation & composition & export handlers
    handleSelectVariation,
    handleGeneratePresetVariations,
    handleAddVariation,
    handleRenameVariation,
    handleDeleteVariation,
    handleRestoreVariation,
    handleVariationBackgroundChange,
    handleRegenerateVariationCopyAI,
    handleCompositionStyleChange,
    handleCompositionStylePatch,
    handleEditableBadgeTextChange,
    handleRestoreCopyFromGenerated,
    handleResetCompositionStyling,
    handleExportFormatChange,
    handleExportQualityChange,
    handleExportAd,
    handleExportAllVariations,
    // Navigation & lifecycle
    handleNextStep,
    handlePrevStep,
    goToStep,
    clearNavigationError,
    reset
  }
}
