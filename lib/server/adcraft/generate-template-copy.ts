import {
  AD_FORMATS,
  AdGenerationRequest,
  GeneratedAdCopy,
  GeneratedAdCopySchema
} from "@/types/adcraft"

function clampText(value: string, maxLength: number): string {
  const normalized = value.replace(/\s+/g, " ").trim()
  if (normalized.length <= maxLength) {
    return normalized
  }
  return `${normalized.slice(0, maxLength - 3).trimEnd()}...`
}

function buildDefaultCta(request: AdGenerationRequest): string {
  if (request.callToAction && request.callToAction.trim().length >= 2) {
    return clampText(request.callToAction, 60)
  }
  const obj = (request.campaignObjective || "").toLowerCase()
  if (obj.includes("awareness") || obj.includes("brand")) {
    return "Explore More"
  }
  if (obj.includes("lead") || obj.includes("signup")) {
    return "Get Started"
  }
  if (request.platform === "linkedin") {
    return "Learn More"
  }
  return "Shop Now"
}

function resolveToneDescriptor(tone: AdGenerationRequest["tone"]): {
  leadPrefix: string
  mood: string
} {
  switch (tone) {
    case "urgent":
      return {
        leadPrefix: "Ready right now:",
        mood: "high-contrast directional studio lighting with crisp dramatic highlights"
      }
    case "luxurious":
      return {
        leadPrefix: "Crafted for distinction:",
        mood: "warm editorial gallery lighting with refined stone textures and soft shadows"
      }
    case "casual":
      return {
        leadPrefix: "Made for everyday life:",
        mood: "bright natural daylight on warm minimalist wood and linen surfaces"
      }
    case "playful":
      return {
        leadPrefix: "Meet your new favorite:",
        mood: "energetic clean studio backdrop with crisp colorful rim light accents"
      }
    case "inspirational":
      return {
        leadPrefix: "Built to elevate your day:",
        mood: "golden hour atmospheric horizon lighting with clean open space"
      }
    case "professional":
    default:
      return {
        leadPrefix: "Designed for reliable performance:",
        mood: "balanced commercial studio softbox lighting on clean neutral slate surface"
      }
  }
}

/**
 * Generates deterministic, non-AI structured advertisement copy strictly from
 * validated Studio Step 1 campaign inputs without inventing product claims or offers.
 */
export function generateDeterministicTemplateCopy(
  request: AdGenerationRequest
): GeneratedAdCopy {
  const productName = request.productName.trim()
  const brandName = request.brandName?.trim()
  const productDescription = request.productDescription.trim().replace(/\.+$/, "")
  const features = (request.productFeatures || [])
    .map(f => f.trim())
    .filter(Boolean)
  const price = request.price?.trim()
  const offer = request.offer?.trim()
  const audience = request.targetAudience?.trim()
  const formatMeta = AD_FORMATS[request.format || "square"]
  const toneStyle = resolveToneDescriptor(request.tone || "professional")
  const cta = buildDefaultCta(request)

  const headlineBase = brandName
    ? `${brandName}: ${productName}`
    : `Discover ${productName}`
  const headline = clampText(
    offer ? `${productName} — ${offer}` : headlineBase,
    150
  )

  const detailSegments = [
    `${toneStyle.leadPrefix} ${productName}${brandName ? ` by ${brandName}` : ""}.`,
    `${productDescription}.`
  ]
  if (features.length > 0) {
    detailSegments.push(`Highlights: ${features.slice(0, 3).join(", ")}.`)
  }
  if (audience) {
    detailSegments.push(`Tailored for ${audience}.`)
  }
  if (price || offer) {
    const commercialTerms = [price, offer].filter(Boolean).join(" • ")
    detailSegments.push(commercialTerms)
  }

  const primaryText = clampText(detailSegments.join(" "), 600)

  const descriptionParts = [
    brandName ? `${productName} by ${brandName}` : productName,
    features[0] || productDescription
  ]
  const description = clampText(descriptionParts.join(" — "), 350)

  const visualDirection = clampText(
    `Feature ${productName} cleanly framed inside the ${formatMeta.label} layout for ${request.platform} using ${toneStyle.mood}, leaving unobstructed negative space for typography and CTA placement.`,
    600
  )

  const backgroundPrompt = clampText(
    `Commercial product photography studio backdrop configured for ${formatMeta.aspectRatio} aspect ratio, ${toneStyle.mood}, clean uncluttered central surface and soft depth of field for product placement, no text, no words, no letters, no logos, no watermarks.`,
    700
  )

  const suggestedPalette =
    request.brandColors && request.brandColors.length > 0
      ? request.brandColors.slice(0, 5)
      : ["#111827", "#2563EB", "#F8FAFC"]

  const headlineAlternatives = [
    clampText(`${productName} for ${request.platform.toUpperCase()}`, 150),
    clampText(
      brandName ? `${brandName} presents ${productName}` : `Explore ${productName}`,
      150
    )
  ].filter(alt => alt !== headline)

  const altPrimary = clampText(
    `${productName}: ${productDescription}.${price ? ` ${price}.` : ""}${offer ? ` ${offer}.` : ""} ${cta}.`,
    600
  )

  const copyAlternatives = altPrimary !== primaryText ? [altPrimary] : []

  const candidate: GeneratedAdCopy = {
    headline,
    primaryText,
    description,
    callToAction: cta,
    visualDirection,
    backgroundPrompt,
    suggestedLayout: {
      textPlacement: request.format === "landscape" ? "left" : "bottom",
      productPlacement: request.format === "landscape" ? "right" : "center",
      colorPaletteSuggestion: suggestedPalette
    },
    ...(headlineAlternatives.length > 0 ? { headlineAlternatives } : {}),
    ...(copyAlternatives.length > 0 ? { copyAlternatives } : {})
  }

  return GeneratedAdCopySchema.parse(candidate)
}
