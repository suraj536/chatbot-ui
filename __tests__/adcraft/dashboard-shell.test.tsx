import React from "react"
import { TextEncoder } from "util"
import { act, fireEvent, render, within } from "@testing-library/react"
import { hydrateRoot } from "react-dom/client"
import { Dashboard, SIDEBAR_WIDTH } from "@/components/ui/dashboard"
import { Sidebar } from "@/components/sidebar/sidebar"
import { Tabs } from "@/components/ui/tabs"
import { ChatbotUIContext } from "@/context/context"

const mockPush = jest.fn()
const mockReplace = jest.fn()
const mockHandleSelectDeviceFile = jest.fn()
let mockPathname = "/ws-123/studio"

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace
  }),
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams()
}))

jest.mock("../../components/chat/chat-hooks/use-select-file-handler", () => ({
  useSelectFileHandler: () => ({
    filesToAccept: ".pdf,.txt,image/*",
    handleSelectDeviceFile: mockHandleSelectDeviceFile
  })
}))

jest.mock("../../components/sidebar/sidebar-switcher", () => ({
  SidebarSwitcher: () => (
    <div data-testid="mock-sidebar-switcher">Switcher Rail</div>
  )
}))

jest.mock("../../components/sidebar/sidebar-content", () => ({
  SidebarContent: ({ contentType }: { contentType: string }) => (
    <div data-testid="mock-sidebar-content">{contentType}</div>
  )
}))

jest.mock("../../components/utility/workspace-switcher", () => ({
  WorkspaceSwitcher: () => <div data-testid="mock-workspace-switcher" />
}))

jest.mock("../../components/workspace/workspace-settings", () => ({
  WorkspaceSettings: () => <div data-testid="mock-workspace-settings" />
}))

function createMockMatchMedia(initialMatches: boolean) {
  let matches = initialMatches
  const listeners = new Set<(event: MediaQueryListEvent) => void>()

  const mql = {
    get matches() {
      return matches
    },
    media: "(max-width: 767px)",
    onchange: null,
    addEventListener: jest.fn(
      (_event: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.add(listener)
      }
    ),
    removeEventListener: jest.fn(
      (_event: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.delete(listener)
      }
    ),
    addListener: jest.fn(),
    removeListener: jest.fn(),
    dispatchEvent: jest.fn()
  }

  return {
    matchMediaFn: jest.fn().mockImplementation(() => mql),
    setMatches(next: boolean) {
      matches = next
      const event = { matches: next, media: "(max-width: 767px)" } as MediaQueryListEvent
      listeners.forEach(listener => listener(event))
    }
  }
}

function renderWithMinimalContext(ui: React.ReactElement) {
  const value = {
    folders: [],
    chats: [],
    presets: [],
    prompts: [],
    files: [],
    collections: [],
    assistants: [],
    tools: [],
    models: [],
    profile: null
  } as any

  return render(
    <ChatbotUIContext.Provider value={value}>{ui}</ChatbotUIContext.Provider>
  )
}

describe("Phase 5.6 Stage 1A — Dashboard containment, responsive sidebar, and toggle accessibility", () => {
  const originalMatchMedia = window.matchMedia
  const originalInnerWidth = window.innerWidth

  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()
    mockPathname = "/ws-123/studio"
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 1280
    })
    window.matchMedia = originalMatchMedia
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: originalInnerWidth
    })
  })

  it("applies min-w-0/min-h-0 flex containment without w-screen/min-w-fit classes and separates toggle rail from content drop pane", () => {
    const { container, getByTestId } = renderWithMinimalContext(
      <Dashboard>
        <div data-testid="studio-child">Studio Content</div>
      </Dashboard>
    )

    const rootEl = container.firstElementChild as HTMLElement
    const toggleBar = getByTestId("dashboard-sidebar-toggle-bar")
    const contentPane = getByTestId("dashboard-content-pane")

    expect(rootEl.className).toContain("min-w-0")
    expect(rootEl.className).toContain("min-h-0")
    expect(rootEl.className).toContain("overflow-hidden")

    expect(contentPane.className).toContain("min-w-0")
    expect(contentPane.className).toContain("min-h-0")
    expect(contentPane.className).toContain("flex-1")
    expect(contentPane.className).not.toContain("w-screen")
    expect(contentPane.className).not.toContain("min-w-[90%]")
    expect(contentPane.className).not.toContain("sm:min-w-fit")

    // Toggle rail is a sibling outside contentPane, preventing overlap or DnD bubbling into contentPane
    expect(contentPane.contains(toggleBar)).toBe(false)
    expect(toggleBar.nextElementSibling).toBe(contentPane)
  })

  it("renders responsive Sidebar without fixed calc inline minWidth/maxWidth styles", () => {
    const { container } = renderWithMinimalContext(
      <Tabs value="chats">
        <Sidebar contentType="chats" showSidebar={true} />
      </Tabs>
    )

    const panel = container.querySelector('[role="tabpanel"]') as HTMLElement
    expect(panel).toBeTruthy()
    expect(panel.className).toContain("min-w-0")
    expect(panel.className).toContain("flex-1")
    expect(panel.style.minWidth).toBe("")
    expect(panel.style.width).toBe("")
  })

  it("preserves desktop push-sidebar state, accessible toggle names, localStorage preference, and Cmd+Shift+S shortcut", () => {
    const mm = createMockMatchMedia(false)
    window.matchMedia = mm.matchMediaFn as any

    const { getByRole, getByTestId, queryByTestId } = renderWithMinimalContext(
      <Dashboard>
        <div>Workspace Body</div>
      </Dashboard>
    )

    const toggle = getByRole("button", { name: "Expand sidebar" })
    expect(toggle.getAttribute("type")).toBe("button")
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    expect(toggle.getAttribute("aria-controls")).toBe(
      "workspace-desktop-sidebar"
    )
    expect(toggle.getAttribute("aria-keyshortcuts")).toBe("Meta+Shift+S")
    expect(toggle.className).toContain("focus-visible:ring-2")

    // Focus should not throw with tooltip trigger attached
    act(() => {
      toggle.focus()
    })
    expect(document.activeElement).toBe(toggle)

    const aside = document.getElementById(
      "workspace-desktop-sidebar"
    ) as HTMLElement
    expect(aside).toBeTruthy()
    expect(aside.style.width).toBe("0px")
    expect(aside.getAttribute("aria-hidden")).toBe("true")
    expect(queryByTestId("mock-sidebar-switcher")).toBeNull()

    // Expanding via button updates accessible name, width, and localStorage
    fireEvent.click(toggle)
    const collapseBtn = getByRole("button", { name: "Collapse sidebar" })
    expect(collapseBtn.getAttribute("aria-expanded")).toBe("true")
    expect(aside.style.width).toBe(`${SIDEBAR_WIDTH}px`)
    expect(aside.getAttribute("aria-hidden")).toBe("false")
    expect(getByTestId("mock-sidebar-switcher")).toBeTruthy()
    expect(localStorage.getItem("showSidebar")).toBe("true")

    // Cmd+Shift+S toggles collapsed and updates localStorage
    fireEvent.keyDown(window, { key: "s", metaKey: true, shiftKey: true })
    expect(getByRole("button", { name: "Expand sidebar" })).toBeTruthy()
    expect(aside.style.width).toBe("0px")
    expect(localStorage.getItem("showSidebar")).toBe("false")
  })

  it("honors explicit saved showSidebar='true' preference on desktop /studio route", () => {
    localStorage.setItem("showSidebar", "true")
    const mm = createMockMatchMedia(false)
    window.matchMedia = mm.matchMediaFn as any
    mockPathname = "/ws-123/studio"

    const { getByRole, getByTestId } = renderWithMinimalContext(
      <Dashboard>
        <div>Studio Body</div>
      </Dashboard>
    )

    const collapseBtn = getByRole("button", { name: "Collapse sidebar" })
    expect(collapseBtn.getAttribute("aria-expanded")).toBe("true")
    const aside = document.getElementById(
      "workspace-desktop-sidebar"
    ) as HTMLElement
    expect(aside.style.width).toBe(`${SIDEBAR_WIDTH}px`)
    expect(getByTestId("mock-sidebar-switcher")).toBeTruthy()
  })

  it("opens an accessible mobile Sheet drawer below 768px without pushing content, supports Close button/Escape, and closes on route navigation or desktop resize", () => {
    localStorage.setItem("showSidebar", "true")
    const mm = createMockMatchMedia(true)
    window.matchMedia = mm.matchMediaFn as any
    mockPathname = "/ws-123/chat"

    const contextValue = {
      folders: [],
      chats: [],
      presets: [],
      prompts: [],
      files: [],
      collections: [],
      assistants: [],
      tools: [],
      models: [],
      profile: null
    } as any

    const { getByRole, queryByRole, rerender } = render(
      <ChatbotUIContext.Provider value={contextValue}>
        <Dashboard>
          <div data-testid="mobile-main">Mobile Content</div>
        </Dashboard>
      </ChatbotUIContext.Provider>
    )

    // Desktop push-sidebar container is not rendered on mobile, and drawer starts closed so content isn't blocked
    expect(document.getElementById("workspace-desktop-sidebar")).toBeNull()
    expect(queryByRole("dialog")).toBeNull()

    const openBtn = getByRole("button", { name: "Open sidebar" })
    expect(openBtn.getAttribute("aria-expanded")).toBe("false")
    expect(openBtn.getAttribute("aria-controls")).toBeNull()

    // Open mobile drawer via toggle button
    fireEvent.click(openBtn)
    const dialog = getByRole("dialog")
    expect(dialog).toBeTruthy()
    expect(dialog.getAttribute("id")).toBe("workspace-mobile-sidebar")
    expect(openBtn.getAttribute("aria-expanded")).toBe("true")
    expect(openBtn.getAttribute("aria-controls")).toBe(
      "workspace-mobile-sidebar"
    )
    expect(within(dialog).getByTestId("mock-sidebar-switcher")).toBeTruthy()

    // Close via explicit accessible close button inside drawer
    const innerCloseBtn = within(dialog).getByRole("button", {
      name: "Close sidebar"
    })
    fireEvent.click(innerCloseBtn)
    expect(queryByRole("dialog")).toBeNull()
    expect(
      getByRole("button", { name: "Open sidebar" }).getAttribute("aria-expanded")
    ).toBe("false")

    // Re-open with Cmd+Shift+S and close via Escape
    fireEvent.keyDown(window, { key: "s", metaKey: true, shiftKey: true })
    expect(getByRole("dialog")).toBeTruthy()
    fireEvent.keyDown(document, { key: "Escape" })
    expect(queryByRole("dialog")).toBeNull()

    // Re-open and navigate pathname -> drawer closes cleanly on route change
    fireEvent.click(getByRole("button", { name: "Open sidebar" }))
    expect(getByRole("dialog")).toBeTruthy()
    mockPathname = "/ws-123/studio"
    rerender(
      <ChatbotUIContext.Provider value={contextValue}>
        <Dashboard>
          <div data-testid="mobile-main">Studio Mobile Content</div>
        </Dashboard>
      </ChatbotUIContext.Provider>
    )
    expect(queryByRole("dialog")).toBeNull()

    // Re-open mobile drawer then resize back to desktop >=768px -> drawer closes and desktop sidebar renders cleanly
    fireEvent.click(getByRole("button", { name: "Open sidebar" }))
    expect(getByRole("dialog")).toBeTruthy()
    act(() => {
      mm.setMatches(false)
    })
    expect(queryByRole("dialog")).toBeNull()
    expect(getByRole("button", { name: "Collapse sidebar" })).toBeTruthy()
  })

  it("handles fallback window.innerWidth resize detection when matchMedia is unavailable and preserves /chat drop overlay", () => {
    ;(window as any).matchMedia = undefined
    mockPathname = "/studio-team/chat"

    const { getByRole, getByTestId, getByText, queryByText } =
      renderWithMinimalContext(
        <Dashboard>
          <div data-testid="chat-route-child">Chat Messages</div>
        </Dashboard>
      )

    expect(getByRole("button", { name: "Expand sidebar" })).toBeTruthy()

    // Resize below 768px without matchMedia
    act(() => {
      Object.defineProperty(window, "innerWidth", {
        writable: true,
        configurable: true,
        value: 390
      })
      window.dispatchEvent(new Event("resize"))
    })

    expect(getByRole("button", { name: "Open sidebar" })).toBeTruthy()

    // Global chat file drop remains intact on /studio-team/chat (pathname containing "studio" in workspace slug)
    const chatChild = getByTestId("chat-route-child")
    const chatFile = new File(["hello"], "notes.txt", { type: "text/plain" })
    fireEvent.dragEnter(chatChild)
    expect(getByText("drop file here")).toBeTruthy()
    fireEvent.drop(getByText("drop file here"), {
      dataTransfer: { files: [chatFile] }
    })
    expect(mockHandleSelectDeviceFile).toHaveBeenCalledWith(chatFile)
    expect(queryByText("drop file here")).toBeNull()
  })

  it("renders identical SSR and initial client hydration markup with saved showSidebar='true' before restoring desktop preference or syncing mobile viewport post-mount", async () => {
    const contextValue = {
      folders: [],
      chats: [],
      presets: [],
      prompts: [],
      files: [],
      collections: [],
      assistants: [],
      tools: [],
      models: [],
      profile: null
    } as any

    const app = (
      <ChatbotUIContext.Provider value={contextValue}>
        <Dashboard>
          <div data-testid="hydrated-child">Hydrated Content</div>
        </Dashboard>
      </ChatbotUIContext.Provider>
    )

    const onRecoverableError = jest.fn()
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
    let desktopRoot: ReturnType<typeof hydrateRoot> | null = null
    let mobileRoot: ReturnType<typeof hydrateRoot> | null = null

    try {
      if (!globalThis.TextEncoder) {
        Object.assign(globalThis, { TextEncoder })
      }
      const { renderToString } = await import("react-dom/server")

      // Even if localStorage is pre-populated, SSR renders deterministic closed desktop markup
      localStorage.setItem("showSidebar", "true")
      const mmDesktop = createMockMatchMedia(false)
      window.matchMedia = mmDesktop.matchMediaFn as any
      const serverHtml = renderToString(app)
      expect(serverHtml).toContain('aria-label="Expand sidebar"')
      expect(serverHtml).not.toContain('aria-label="Collapse sidebar"')
      errorSpy.mockClear()

      // 1) Desktop client hydrating with saved showSidebar='true' -> no hydration mismatch, restores 350px sidebar post-mount
      const desktopContainer = document.createElement("div")
      desktopContainer.innerHTML = serverHtml
      document.body.appendChild(desktopContainer)

      try {
        await act(async () => {
          desktopRoot = hydrateRoot(desktopContainer, app, {
            onRecoverableError
          })
        })

        expect(onRecoverableError).not.toHaveBeenCalled()
        expect(errorSpy).not.toHaveBeenCalled()

        const desktopAside = desktopContainer.querySelector(
          "#workspace-desktop-sidebar"
        ) as HTMLElement
        expect(desktopAside).toBeTruthy()
        expect(desktopAside.style.width).toBe(`${SIDEBAR_WIDTH}px`)
        const collapseBtn = within(desktopContainer).getByRole("button", {
          name: "Collapse sidebar"
        })
        expect(collapseBtn.getAttribute("aria-expanded")).toBe("true")
        expect(localStorage.getItem("showSidebar")).toBe("true")
      } finally {
        if (desktopRoot) {
          act(() => {
            desktopRoot?.unmount()
          })
        }
        desktopContainer.remove()
      }

      // 2) Mobile browser (<768px) hydrating that same SSR HTML with saved showSidebar='true' -> no hydration mismatch
      const mmMobile = createMockMatchMedia(true)
      window.matchMedia = mmMobile.matchMediaFn as any
      Object.defineProperty(window, "innerWidth", {
        writable: true,
        configurable: true,
        value: 390
      })

      const mobileContainer = document.createElement("div")
      mobileContainer.innerHTML = serverHtml
      document.body.appendChild(mobileContainer)

      try {
        await act(async () => {
          mobileRoot = hydrateRoot(mobileContainer, app, { onRecoverableError })
        })

        expect(onRecoverableError).not.toHaveBeenCalled()
        expect(errorSpy).not.toHaveBeenCalled()

        // Post-mount effect synced mobile viewport without opening modal Sheet or overwriting desktop preference
        expect(
          mobileContainer.querySelector("#workspace-desktop-sidebar")
        ).toBeNull()
        const toggle = within(mobileContainer).getByRole("button", {
          name: "Open sidebar"
        })
        expect(toggle.getAttribute("aria-expanded")).toBe("false")
        expect(localStorage.getItem("showSidebar")).toBe("true")
      } finally {
        if (mobileRoot) {
          act(() => {
            mobileRoot?.unmount()
          })
        }
        mobileContainer.remove()
      }
    } finally {
      errorSpy.mockRestore()
    }

    // 3) Switching between desktop and mobile preserves saved desktop showSidebar='true'
    localStorage.setItem("showSidebar", "true")
    const mmToggle = createMockMatchMedia(false)
    window.matchMedia = mmToggle.matchMediaFn as any
    const desktopView = renderWithMinimalContext(
      <Dashboard>
        <div>Responsive Check</div>
      </Dashboard>
    )
    expect(
      desktopView.getByRole("button", { name: "Collapse sidebar" })
    ).toBeTruthy()

    act(() => {
      mmToggle.setMatches(true)
    })
    expect(
      desktopView.getByRole("button", { name: "Open sidebar" })
    ).toBeTruthy()
    expect(localStorage.getItem("showSidebar")).toBe("true")

    act(() => {
      mmToggle.setMatches(false)
    })
    expect(
      desktopView.getByRole("button", { name: "Collapse sidebar" })
    ).toBeTruthy()
    expect(localStorage.getItem("showSidebar")).toBe("true")
  })
})
