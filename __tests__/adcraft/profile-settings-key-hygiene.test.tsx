import React from "react"
import { fireEvent, render, waitFor } from "@testing-library/react"
import { ChatbotUIContext } from "@/context/context"
import { ProfileSettings } from "@/components/utility/profile-settings"

const mockUpdateProfile = jest.fn()

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: jest.fn(),
    refresh: jest.fn()
  })
}))

jest.mock("next/image", () => ({
  __esModule: true,
  default: (props: any) => React.createElement("img", { alt: props.alt || "" })
}))

jest.mock("sonner", () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn()
  }
}))

jest.mock("../../db/profile", () => ({
  updateProfile: (...args: any[]) => mockUpdateProfile(...args)
}))

jest.mock("../../db/storage/profile-images", () => ({
  uploadProfileImage: jest.fn()
}))

jest.mock("../../lib/supabase/browser-client", () => ({
  supabase: {
    auth: {
      signOut: jest.fn()
    },
    from: jest.fn()
  }
}))

jest.mock("../../lib/models/fetch-models", () => ({
  fetchOpenRouterModels: jest.fn().mockResolvedValue([])
}))

jest.mock("../../lib/export-old-data", () => ({
  exportLocalStorageAsJSON: jest.fn()
}))

jest.mock("../../components/utility/theme-switcher", () => ({
  ThemeSwitcher: () => React.createElement("div", null, "Theme")
}))

jest.mock("../../components/ui/sheet", () => ({
  Sheet: ({ children }: any) => React.createElement("div", null, children),
  SheetTrigger: ({ children }: any) => React.createElement("div", null, children),
  SheetContent: ({ children }: any) => React.createElement("div", null, children),
  SheetHeader: ({ children }: any) => React.createElement("div", null, children),
  SheetTitle: ({ children }: any) => React.createElement("div", null, children)
}))

jest.mock("../../components/ui/tabs", () => ({
  Tabs: ({ children }: any) => React.createElement("div", null, children),
  TabsList: ({ children }: any) => React.createElement("div", null, children),
  TabsTrigger: ({ children }: any) =>
    React.createElement("button", { type: "button" }, children),
  TabsContent: ({ children }: any) => React.createElement("div", null, children)
}))

describe("Checkpoint G4 — ProfileSettings Hidden Stale Gemini Key Control", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("identifies a stale saved personal Gemini key when server env key is active, lets the user clear it safely without exposing secrets, and preserves other profile fields", async () => {
    const mockSetProfile = jest.fn()
    const baseProfile = {
      id: "prof-1",
      user_id: "user-1",
      display_name: "AdCraft User",
      username: "adcraft_user",
      profile_context: "Brand voice notes",
      image_url: "",
      image_path: "",
      openai_api_key: "sk-unrelated-keep-me",
      openai_organization_id: "",
      anthropic_api_key: "",
      google_gemini_api_key: "AIzaSyStaleHiddenProfileKey_999",
      mistral_api_key: "",
      groq_api_key: "",
      perplexity_api_key: "",
      use_azure_openai: false,
      azure_openai_api_key: "",
      azure_openai_endpoint: "",
      azure_openai_35_turbo_id: "",
      azure_openai_45_turbo_id: "",
      azure_openai_45_vision_id: "",
      azure_openai_embeddings_id: "",
      openrouter_api_key: "",
      stability_api_key: ""
    } as any

    mockUpdateProfile.mockResolvedValue({
      ...baseProfile,
      google_gemini_api_key: ""
    })

    const { container, getByText } = render(
      React.createElement(
        ChatbotUIContext.Provider,
        {
          value: {
            profile: baseProfile,
            setProfile: mockSetProfile,
            envKeyMap: { google: true },
            setAvailableHostedModels: jest.fn(),
            setAvailableOpenRouterModels: jest.fn(),
            availableOpenRouterModels: []
          } as any
        },
        React.createElement(ProfileSettings, null)
      )
    )

    expect(getByText("Google Gemini API key set by admin.")).toBeTruthy()
    expect(
      getByText(
        "A personal Gemini API key saved in your profile currently overrides the server environment key."
      )
    ).toBeTruthy()
    expect(container.textContent).not.toContain(
      "AIzaSyStaleHiddenProfileKey_999"
    )

    fireEvent.click(getByText("Clear saved personal key"))
    expect(
      getByText(
        "Personal Gemini API key marked for removal. Click Save to apply server environment key."
      )
    ).toBeTruthy()

    fireEvent.click(getByText("Save"))

    await waitFor(() => {
      expect(mockUpdateProfile).toHaveBeenCalledWith(
        "prof-1",
        expect.objectContaining({
          display_name: "AdCraft User",
          username: "adcraft_user",
          openai_api_key: "sk-unrelated-keep-me",
          google_gemini_api_key: ""
        })
      )
    })
  })
})
