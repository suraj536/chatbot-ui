import { checkApiKey, getServerProfile } from "@/lib/server/server-chat-helpers"
import { ChatSettings } from "@/types"
import { OpenAIStream, StreamingTextResponse } from "ai"
import { ServerRuntime } from "next"
import OpenAI from "openai"
import { ChatCompletionCreateParamsBase } from "openai/resources/chat/completions.mjs"

export const runtime: ServerRuntime = "edge"

export async function POST(request: Request) {
  const json = await request.json()
  const { chatSettings, messages } = json as {
    chatSettings: ChatSettings
    messages: any[]
  }

  try {
    const profile = await getServerProfile()

    checkApiKey(profile.openai_api_key, "OpenAI")

    const openai = new OpenAI({
      apiKey: profile.openai_api_key || "",
      organization: profile.openai_organization_id
    })

    const response = await openai.chat.completions.create({
      model: chatSettings.model as ChatCompletionCreateParamsBase["model"],
      messages: messages as ChatCompletionCreateParamsBase["messages"],
      temperature: chatSettings.temperature,
      max_tokens:
        chatSettings.model === "gpt-4-vision-preview" ||
        chatSettings.model === "gpt-4o"
          ? 4096
          : null, // TODO: Fix
      stream: true
    })

    const stream = OpenAIStream(response)

    return new StreamingTextResponse(stream)
  } catch (error: any) {
    let errorMessage = error.message || "An unexpected error occurred"
    let errorCode = error.status || 500

    if (errorMessage.toLowerCase().includes("api key not found")) {
      errorMessage =
        "OpenAI API Key not found. Please set it in your profile settings."
      errorCode = 400
    } else if (
      errorMessage.toLowerCase().includes("incorrect api key") ||
      errorCode === 401
    ) {
      errorMessage =
        "OpenAI API Key is incorrect. Please fix it in your profile settings."
      errorCode = 401
    } else if (errorMessage.toLowerCase().includes("user not found")) {
      errorMessage = "User session not found. Please log in again."
      errorCode = 401
    } else if (errorMessage.toLowerCase().includes("profile not found")) {
      errorMessage = "User profile not found. Please set up your profile."
      errorCode = 404
    } else if (
      errorMessage.toLowerCase().includes("rate limit") ||
      errorCode === 429
    ) {
      errorMessage =
        "OpenAI rate limit reached or quota exhausted. Please check your account."
      errorCode = 429
    }

    console.error("OpenAI API route error:", {
      status: errorCode,
      name: error?.name,
      message: errorMessage
    })

    return new Response(JSON.stringify({ message: errorMessage }), {
      status: errorCode,
      headers: { "Content-Type": "application/json" }
    })
  }
}
