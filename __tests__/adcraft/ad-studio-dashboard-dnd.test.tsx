import React from "react"
import {
  act,
  createEvent,
  fireEvent,
  render
} from "@testing-library/react"
import { Dashboard } from "@/components/ui/dashboard"
import { AdStudio } from "@/components/adcraft/ad-studio"
import { AdStudioConfigStep } from "@/components/adcraft/ad-studio-config-step"
import {
  initialAsset,
  initialStudioConfig
} from "@/lib/adcraft/use-ad-studio"

const mockHandleSelectDeviceFile = jest.fn()

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn()
  }),
  usePathname: () => "/ws-123/studio",
  useSearchParams: () => new URLSearchParams()
}))

jest.mock("../../components/chat/chat-hooks/use-select-file-handler", () => ({
  useSelectFileHandler: () => ({
    filesToAccept: ".pdf,.txt,image/*",
    handleSelectDeviceFile: mockHandleSelectDeviceFile
  })
}))

jest.mock("../../components/sidebar/sidebar", () => ({
  Sidebar: () => null
}))

jest.mock("../../components/sidebar/sidebar-switcher", () => ({
  SidebarSwitcher: () => null
}))

function buildValidPngDataUrl(width = 128, height = 128): string {
  const bytes = new Uint8Array(29)
  // PNG signature
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  // IHDR length = 13
  bytes.set([0x00, 0x00, 0x00, 0x0d], 8)
  // "IHDR"
  bytes.set([0x49, 0x48, 0x44, 0x52], 12)
  // Width & Height (big endian)
  bytes[16] = (width >>> 24) & 0xff
  bytes[17] = (width >>> 16) & 0xff
  bytes[18] = (width >>> 8) & 0xff
  bytes[19] = width & 0xff
  bytes[20] = (height >>> 24) & 0xff
  bytes[21] = (height >>> 16) & 0xff
  bytes[22] = (height >>> 8) & 0xff
  bytes[23] = height & 0xff
  // Bit depth 8, colorType 6 (RGBA)
  bytes[24] = 8
  bytes[25] = 6
  bytes[26] = 0
  bytes[27] = 0
  bytes[28] = 0
  return `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`
}

describe("Phase 5.5 Step 6 — Dashboard & Ad Studio Drag-and-Drop Integration (INT-01)", () => {
  const originalFileReader = global.FileReader
  const validPngDataUrl = buildValidPngDataUrl(128, 128)

  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()

    class MockFileReader {
      result: string | null = null
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      readAsDataURL(_blob: Blob) {
        this.result = validPngDataUrl
        setTimeout(() => {
          this.onload?.()
        }, 0)
      }
    }

    global.FileReader = MockFileReader as any
  })

  afterEach(() => {
    global.FileReader = originalFileReader
  })

  it("does not activate Dashboard drag overlay during product dropzone drag events, keeps AdStudio mounted, and accepts dropped product files", async () => {
    const {
      getByLabelText,
      getByRole,
      getByTestId,
      getByText,
      queryByText
    } = render(
      <Dashboard>
        <AdStudio workspaceId="ws-123" />
      </Dashboard>
    )

    const productNameInput = getByLabelText(/Product Name/i) as HTMLInputElement
    fireEvent.change(productNameInput, {
      target: { value: "Lumina Studio Pro" }
    })

    const productDropzone = getByRole("button", {
      name: "Upload product image"
    })
    const productFile = new File(["png-bytes"], "product-cutout.png", {
      type: "image/png"
    })
    Object.defineProperty(productFile, "size", { value: 4096 })

    fireEvent.dragEnter(productDropzone, {
      dataTransfer: { files: [productFile] }
    })
    expect(queryByText("drop file here")).toBeNull()
    expect(getByTestId("ad-studio-scroll-container")).toBeTruthy()

    fireEvent.dragOver(productDropzone, {
      dataTransfer: { files: [productFile] }
    })
    expect(queryByText("drop file here")).toBeNull()

    await act(async () => {
      fireEvent.drop(productDropzone, {
        dataTransfer: { files: [productFile] }
      })
      await new Promise(resolve => setTimeout(resolve, 20))
    })

    expect(queryByText("drop file here")).toBeNull()
    expect(mockHandleSelectDeviceFile).not.toHaveBeenCalled()
    // AdStudio stayed mounted with entered state preserved and uploaded product asset shown
    expect(
      (getByLabelText(/Product Name/i) as HTMLInputElement).value
    ).toBe("Lumina Studio Pro")
    expect(getByText("product-cutout.png")).toBeTruthy()
    expect(getByTestId("step1-product-preview-frame")).toBeTruthy()
  })

  it("does not activate Dashboard drag overlay during logo dropzone drag events, keeps AdStudio mounted, and accepts dropped logo files", async () => {
    const {
      getByLabelText,
      getByRole,
      getByTestId,
      getByText,
      queryByText
    } = render(
      <Dashboard>
        <AdStudio workspaceId="ws-123" />
      </Dashboard>
    )

    const productNameInput = getByLabelText(/Product Name/i) as HTMLInputElement
    fireEvent.change(productNameInput, {
      target: { value: "Aero Audio Brand" }
    })

    const logoDropzone = getByRole("button", {
      name: "Upload brand logo (Optional)"
    })
    const logoFile = new File(["logo-bytes"], "brand-mark.png", {
      type: "image/png"
    })
    Object.defineProperty(logoFile, "size", { value: 2048 })

    fireEvent.dragEnter(logoDropzone, {
      dataTransfer: { files: [logoFile] }
    })
    expect(queryByText("drop file here")).toBeNull()
    expect(getByTestId("ad-studio-scroll-container")).toBeTruthy()

    fireEvent.dragOver(logoDropzone, {
      dataTransfer: { files: [logoFile] }
    })
    expect(queryByText("drop file here")).toBeNull()

    await act(async () => {
      fireEvent.drop(logoDropzone, {
        dataTransfer: { files: [logoFile] }
      })
      await new Promise(resolve => setTimeout(resolve, 20))
    })

    expect(queryByText("drop file here")).toBeNull()
    expect(mockHandleSelectDeviceFile).not.toHaveBeenCalled()
    expect(
      (getByLabelText(/Product Name/i) as HTMLInputElement).value
    ).toBe("Aero Audio Brand")
    expect(getByText("brand-mark.png")).toBeTruthy()
  })

  it("prevents Dashboard drag overlay and chat file-drop handler when dragging or dropping elsewhere inside AdStudio", () => {
    const { getByLabelText, getByTestId, getByText, queryByText } = render(
      <Dashboard>
        <AdStudio workspaceId="ws-123" />
      </Dashboard>
    )

    const productNameInput = getByLabelText(/Product Name/i) as HTMLInputElement
    fireEvent.change(productNameInput, {
      target: { value: "Persistent Campaign Name" }
    })

    const studioContainer = getByTestId("ad-studio-scroll-container")
    const studioHeading = getByText("AdCraft Advertisement Studio")
    const strayFile = new File(["stray-bytes"], "notes.pdf", {
      type: "application/pdf"
    })

    fireEvent.dragEnter(productNameInput, {
      dataTransfer: { files: [strayFile] }
    })
    fireEvent.dragOver(studioHeading, {
      dataTransfer: { files: [strayFile] }
    })
    fireEvent.drop(studioContainer, {
      dataTransfer: { files: [strayFile] }
    })
    fireEvent.dragLeave(studioContainer)

    expect(queryByText("drop file here")).toBeNull()
    expect(mockHandleSelectDeviceFile).not.toHaveBeenCalled()
    expect(getByTestId("ad-studio-scroll-container")).toBeTruthy()
    expect(
      (getByLabelText(/Product Name/i) as HTMLInputElement).value
    ).toBe("Persistent Campaign Name")
  })

  it("does not activate Dashboard drag overlay or unmount AdStudio when dragging a file over outer sidebar toggle controls on /studio", () => {
    const {
      getByLabelText,
      getByRole,
      getByTestId,
      queryByText
    } = render(
      <Dashboard>
        <AdStudio workspaceId="ws-123" />
      </Dashboard>
    )

    const productNameInput = getByLabelText(/Product Name/i) as HTMLInputElement
    fireEvent.change(productNameInput, {
      target: { value: "Outer Toggle Safe Campaign" }
    })

    const toggleBar = getByTestId("dashboard-sidebar-toggle-bar")
    const toggleBtn = getByRole("button", { name: "Expand sidebar" })
    const strayFile = new File(["png-bytes"], "overlay.png", {
      type: "image/png"
    })

    for (const target of [toggleBtn, toggleBar]) {
      const dragEnterEvent = createEvent.dragEnter(target, {
        dataTransfer: { files: [strayFile] }
      })
      const enterPrevent = jest.spyOn(dragEnterEvent, "preventDefault")
      const enterStop = jest.spyOn(dragEnterEvent, "stopPropagation")
      fireEvent(target, dragEnterEvent)

      expect(enterPrevent).toHaveBeenCalled()
      expect(enterStop).toHaveBeenCalled()
      expect(queryByText("drop file here")).toBeNull()
      expect(getByTestId("ad-studio-scroll-container")).toBeTruthy()

      const dropEvent = createEvent.drop(target, {
        dataTransfer: { files: [strayFile] }
      })
      const dropPrevent = jest.spyOn(dropEvent, "preventDefault")
      const dropStop = jest.spyOn(dropEvent, "stopPropagation")
      fireEvent(target, dropEvent)

      expect(dropPrevent).toHaveBeenCalled()
      expect(dropStop).toHaveBeenCalled()
      expect(queryByText("drop file here")).toBeNull()
    }

    // Expanding desktop sidebar and dragging over the desktop sidebar landmark must not trigger overlay
    fireEvent.click(toggleBtn)
    const desktopSidebar = getByRole("complementary", {
      name: "Workspace navigation"
    })
    fireEvent.dragEnter(desktopSidebar, {
      dataTransfer: { files: [strayFile] }
    })
    fireEvent.drop(desktopSidebar, {
      dataTransfer: { files: [strayFile] }
    })

    expect(queryByText("drop file here")).toBeNull()
    expect(mockHandleSelectDeviceFile).not.toHaveBeenCalled()
    expect(getByTestId("ad-studio-scroll-container")).toBeTruthy()
    expect(
      (getByLabelText(/Product Name/i) as HTMLInputElement).value
    ).toBe("Outer Toggle Safe Campaign")
  })

  it("stops dragEnter, dragOver, dragLeave, and drop propagation on both AdStudioConfigStep dropzones and forwards dropped files", async () => {
    const onProductImageSelect = jest.fn().mockResolvedValue(true)
    const onLogoImageSelect = jest.fn().mockResolvedValue(true)

    const { getByRole } = render(
      <AdStudioConfigStep
        config={initialStudioConfig}
        productImage={initialAsset}
        logoImage={initialAsset}
        validationErrors={{}}
        onConfigChange={jest.fn()}
        onProductImageSelect={onProductImageSelect}
        onProductImageRemove={jest.fn()}
        onLogoImageSelect={onLogoImageSelect}
        onLogoImageRemove={jest.fn()}
        onContinue={jest.fn()}
      />
    )

    const productDropzone = getByRole("button", {
      name: "Upload product image"
    })
    const logoDropzone = getByRole("button", {
      name: "Upload brand logo (Optional)"
    })

    const productFile = new File(["p"], "product.png", { type: "image/png" })
    const logoFile = new File(["l"], "logo.png", { type: "image/png" })

    for (const [zone, file, handler] of [
      [productDropzone, productFile, onProductImageSelect],
      [logoDropzone, logoFile, onLogoImageSelect]
    ] as const) {
      const dragEnterEvent = createEvent.dragEnter(zone, {
        dataTransfer: { files: [file] }
      })
      const enterPrevent = jest.spyOn(dragEnterEvent, "preventDefault")
      const enterStop = jest.spyOn(dragEnterEvent, "stopPropagation")
      fireEvent(zone, dragEnterEvent)
      expect(enterPrevent).toHaveBeenCalled()
      expect(enterStop).toHaveBeenCalled()

      const dropEvent = createEvent.drop(zone, {
        dataTransfer: { files: [file] }
      })
      const dropPrevent = jest.spyOn(dropEvent, "preventDefault")
      const dropStop = jest.spyOn(dropEvent, "stopPropagation")
      await act(async () => {
        fireEvent(zone, dropEvent)
      })
      expect(dropPrevent).toHaveBeenCalled()
      expect(dropStop).toHaveBeenCalled()
      expect(handler).toHaveBeenCalledWith(file)
    }
  })

  it("preserves Dashboard chat drag-and-drop overlay and handleSelectDeviceFile outside AdStudio", () => {
    const { getByTestId, getByText, queryByText } = render(
      <Dashboard>
        <div data-testid="chat-outside-studio">Active Chat Workspace</div>
      </Dashboard>
    )

    const chatPane = getByTestId("chat-outside-studio")
    const chatFile = new File(["pdf-bytes"], "brief.pdf", {
      type: "application/pdf"
    })

    fireEvent.dragEnter(chatPane)
    expect(getByText("drop file here")).toBeTruthy()
    expect(queryByText("Active Chat Workspace")).toBeNull()

    const overlay = getByText("drop file here")
    fireEvent.drop(overlay, {
      dataTransfer: { files: [chatFile] }
    })

    expect(mockHandleSelectDeviceFile).toHaveBeenCalledTimes(1)
    expect(mockHandleSelectDeviceFile).toHaveBeenCalledWith(chatFile)
    expect(queryByText("drop file here")).toBeNull()
    expect(getByTestId("chat-outside-studio")).toBeTruthy()
  })
})
