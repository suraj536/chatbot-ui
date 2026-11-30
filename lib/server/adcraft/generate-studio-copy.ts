import {
  AdGenerationRequest,
  CopyProvider,
  GeneratedAdCopy,
  getCopyProviderForModel,
  isSupportedCopyModel,
  isSupportedCopyProvider,
  resolveDefaultCopyModel,
  resolveDefaultCopyProvider,
  SupportedCopyModel,
  TEMPLATE_COPY_MODEL
} from "@/types/adcraft"
import {
  AdCopyGenerationError,
  generateAdvertisingCopy
} from "@/lib/server/adcraft/generate-ad-copy"
import { generateCloudflareCopy } from "@/lib/server/adcraft/generate-cloudflare-copy"
import { generateDeterministicTemplateCopy } from "@/lib/server/adcraft/generate-template-copy"

export interface GenerateStudioAdCopyParams {
  request: AdGenerationRequest
  provider?: CopyProvider | string
  modelId?: SupportedCopyModel | string
  cloudflareAccountId?: string
  cloudflareApiToken?: string
  geminiApiKey?: string
  fetchFn?: typeof fetch
  requestId?: string
  timeoutMs?: number
}

export interface StudioAdCopyResult {
  copy: GeneratedAdCopy
  provider: CopyProvider
  modelId: SupportedCopyModel
  source: "ai" | "template"
}

/**
 * Provider-independent copy-generation orchestrator for AdCraft AI Studio.
 * Defaults to Cloudflare Workers AI, retains Google Gemini as explicit backup,
 * and supports clearly attributed deterministic template generation without
 * silent provider failover.
 */
export async function generateStudioAdCopy({
  request,
  provider,
  modelId,
  cloudflareAccountId = "",
  cloudflareApiToken = "",
  geminiApiKey = "",
  fetchFn,
  requestId,
  timeoutMs
}: GenerateStudioAdCopyParams): Promise<StudioAdCopyResult> {
  if (provider !== undefined && !isSupportedCopyProvider(provider)) {
    throw new AdCopyGenerationError(
      `Unsupported copy provider '${String(provider)}'. Supported providers are: cloudflare, gemini, template.`,
      400,
      "INVALID_PROVIDER"
    )
  }

  const resolvedProvider: CopyProvider =
    provider !== undefined
      ? (provider as CopyProvider)
      : modelId
        ? getCopyProviderForModel(modelId)
        : resolveDefaultCopyProvider(request.provider)

  const resolvedModelId = (modelId ||
    resolveDefaultCopyModel(resolvedProvider)) as SupportedCopyModel

  if (
    !isSupportedCopyModel(resolvedModelId) ||
    getCopyProviderForModel(resolvedModelId) !== resolvedProvider
  ) {
    throw new AdCopyGenerationError(
      `Model '${resolvedModelId}' is not supported by provider '${resolvedProvider}'.`,
      400,
      "INVALID_MODEL"
    )
  }

  if (resolvedProvider === "template") {
    const copy = generateDeterministicTemplateCopy(request)
    return {
      copy,
      provider: "template",
      modelId: TEMPLATE_COPY_MODEL,
      source: "template"
    }
  }

  if (resolvedProvider === "gemini") {
    const copy = await generateAdvertisingCopy({
      request,
      apiKey: geminiApiKey,
      modelId: resolvedModelId,
      fetchFn,
      requestId,
      timeoutMs
    })
    return {
      copy,
      provider: "gemini",
      modelId: resolvedModelId,
      source: "ai"
    }
  }

  const copy = await generateCloudflareCopy({
    request,
    accountId: cloudflareAccountId,
    apiToken: cloudflareApiToken,
    modelId: resolvedModelId,
    fetchFn,
    requestId,
    timeoutMs
  })

  return {
    copy,
    provider: "cloudflare",
    modelId: resolvedModelId,
    source: "ai"
  }
}
