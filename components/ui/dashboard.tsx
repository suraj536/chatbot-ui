"use client"

import { Sidebar } from "@/components/sidebar/sidebar"
import { SidebarSwitcher } from "@/components/sidebar/sidebar-switcher"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from "@/components/ui/sheet"
import { Tabs } from "@/components/ui/tabs"
import { WithTooltip } from "@/components/ui/with-tooltip"
import useHotkey from "@/lib/hooks/use-hotkey"
import { cn } from "@/lib/utils"
import { ContentType } from "@/types"
import {
  IconChevronCompactRight,
  IconLayoutSidebar,
  IconX
} from "@tabler/icons-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { FC, useCallback, useEffect, useState } from "react"
import { useSelectFileHandler } from "../chat/chat-hooks/use-select-file-handler"
import { CommandK } from "../utility/command-k"

export const SIDEBAR_WIDTH = 350
const MOBILE_BREAKPOINT_QUERY = "(max-width: 767px)"
const DESKTOP_SIDEBAR_ID = "workspace-desktop-sidebar"
const MOBILE_SIDEBAR_ID = "workspace-mobile-sidebar"

function getIsMobileViewport(): boolean {
  if (typeof window === "undefined") {
    return false
  }
  if (typeof window.matchMedia === "function") {
    return window.matchMedia(MOBILE_BREAKPOINT_QUERY).matches
  }
  return window.innerWidth < 768
}

interface DashboardProps {
  children: React.ReactNode
}

export const Dashboard: FC<DashboardProps> = ({ children }) => {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const tabValue = searchParams.get("tab") || "chats"

  const { handleSelectDeviceFile } = useSelectFileHandler()

  const [contentType, setContentType] = useState<ContentType>(
    tabValue as ContentType
  )
  const [showSidebar, setShowSidebar] = useState<boolean>(false)
  const [isMobile, setIsMobile] = useState<boolean>(false)
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false)
  const [isDragging, setIsDragging] = useState(false)

  useEffect(() => {
    if (typeof window === "undefined") {
      return
    }
    setShowSidebar(window.localStorage.getItem("showSidebar") === "true")
  }, [])

  useEffect(() => {
    if (typeof window === "undefined") {
      return
    }

    const syncViewport = () => {
      setIsMobile(getIsMobileViewport())
    }

    syncViewport()
    window.addEventListener("resize", syncViewport)

    if (typeof window.matchMedia !== "function") {
      return () => {
        window.removeEventListener("resize", syncViewport)
      }
    }

    const mediaQueryList = window.matchMedia(MOBILE_BREAKPOINT_QUERY)
    const handleMediaChange = (event: MediaQueryListEvent) => {
      setIsMobile(event.matches)
    }

    if (typeof mediaQueryList.addEventListener === "function") {
      mediaQueryList.addEventListener("change", handleMediaChange)
    } else if (typeof mediaQueryList.addListener === "function") {
      mediaQueryList.addListener(handleMediaChange)
    }

    return () => {
      window.removeEventListener("resize", syncViewport)
      if (typeof mediaQueryList.removeEventListener === "function") {
        mediaQueryList.removeEventListener("change", handleMediaChange)
      } else if (typeof mediaQueryList.removeListener === "function") {
        mediaQueryList.removeListener(handleMediaChange)
      }
    }
  }, [])

  useEffect(() => {
    if (!isMobile) {
      setIsMobileSidebarOpen(false)
    }
  }, [isMobile])

  useEffect(() => {
    setIsMobileSidebarOpen(false)
  }, [pathname])

  const handleToggleSidebar = useCallback(() => {
    if (isMobile) {
      setIsMobileSidebarOpen(prevState => !prevState)
      return
    }

    setShowSidebar(prevState => {
      const nextState = !prevState
      if (typeof window !== "undefined") {
        window.localStorage.setItem("showSidebar", String(nextState))
      }
      return nextState
    })
  }, [isMobile])

  useHotkey("s", handleToggleSidebar)

  const onFileDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()

    const files = event.dataTransfer.files
    const file = files[0]

    handleSelectDeviceFile(file)

    setIsDragging(false)
  }

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(true)
  }

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
  }

  const onDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
  }

  const handleShellControlDragBoundary = (
    event: React.DragEvent<HTMLElement>
  ) => {
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(false)
  }

  const isSidebarOpen = isMobile ? isMobileSidebarOpen : showSidebar
  const toggleLabel = isMobile
    ? isSidebarOpen
      ? "Close sidebar"
      : "Open sidebar"
    : isSidebarOpen
      ? "Collapse sidebar"
      : "Expand sidebar"

  return (
    <div className="flex size-full min-h-0 min-w-0 overflow-hidden">
      <CommandK />

      {!isMobile && (
        <aside
          id={DESKTOP_SIDEBAR_ID}
          aria-label="Workspace navigation"
          aria-hidden={!showSidebar}
          className={cn(
            "hidden shrink-0 overflow-hidden duration-200 md:flex dark:border-none",
            showSidebar ? "border-r-2" : "border-r-0"
          )}
          style={{
            width: showSidebar ? `${SIDEBAR_WIDTH}px` : "0px"
          }}
        >
          {showSidebar && (
            <Tabs
              className="flex size-full min-w-0"
              value={contentType}
              onValueChange={tabValue => {
                setContentType(tabValue as ContentType)
                router.replace(`${pathname}?tab=${tabValue}`)
              }}
            >
              <SidebarSwitcher onContentTypeChange={setContentType} />

              <Sidebar contentType={contentType} showSidebar={showSidebar} />
            </Tabs>
          )}
        </aside>
      )}

      {isMobile && (
        <Sheet open={isMobileSidebarOpen} onOpenChange={setIsMobileSidebarOpen}>
          <SheetContent
            id={MOBILE_SIDEBAR_ID}
            side="left"
            className="flex h-full w-[350px] max-w-[90vw] flex-col gap-0 p-0 sm:max-w-[350px]"
          >
            <SheetHeader className="flex flex-row items-center justify-between space-y-0 border-b px-3 py-2">
              <SheetTitle className="text-sm font-semibold">
                Workspace Navigation
              </SheetTitle>
              <SheetDescription className="sr-only">
                Browse chats, workspace resources, settings, and AdCraft Studio.
              </SheetDescription>
              <SheetClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Close sidebar"
                  className="size-8"
                >
                  <IconX aria-hidden="true" className="size-4" />
                </Button>
              </SheetClose>
            </SheetHeader>

            <Tabs
              className="flex min-h-0 flex-1"
              value={contentType}
              onValueChange={tabValue => {
                setContentType(tabValue as ContentType)
                router.replace(`${pathname}?tab=${tabValue}`)
              }}
            >
              <SidebarSwitcher onContentTypeChange={setContentType} />

              <Sidebar contentType={contentType} showSidebar={true} />
            </Tabs>
          </SheetContent>
        </Sheet>
      )}

      <div className="bg-muted/50 relative flex h-full min-h-0 min-w-0 flex-1 flex-col md:flex-row">
        <div
          data-testid="dashboard-sidebar-toggle-bar"
          className="border-border/60 bg-background/80 flex shrink-0 items-center justify-between border-b px-2 py-1.5 md:w-10 md:flex-col md:justify-start md:border-b-0 md:border-r md:bg-transparent md:px-1 md:py-2.5"
          onDragEnter={handleShellControlDragBoundary}
          onDragOver={handleShellControlDragBoundary}
          onDragLeave={handleShellControlDragBoundary}
          onDrop={handleShellControlDragBoundary}
        >
          <WithTooltip
            asChild
            delayDuration={300}
            side={isMobile ? "bottom" : "right"}
            display={
              <div className="flex items-center gap-2 text-xs">
                <span>{toggleLabel}</span>
                <kbd className="bg-muted text-muted-foreground rounded border px-1 py-0.5 font-mono text-[10px]">
                  ⌘⇧S
                </kbd>
              </div>
            }
            trigger={
              <Button
                type="button"
                data-testid="dashboard-sidebar-toggle"
                variant="ghost"
                size="icon"
                aria-label={toggleLabel}
                aria-expanded={isSidebarOpen}
                aria-controls={
                  !isMobile
                    ? DESKTOP_SIDEBAR_ID
                    : isSidebarOpen
                      ? MOBILE_SIDEBAR_ID
                      : undefined
                }
                aria-keyshortcuts="Meta+Shift+S"
                className="text-muted-foreground hover:text-foreground focus-visible:ring-ring focus-visible:ring-offset-background size-9 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 md:size-8"
                onClick={handleToggleSidebar}
                onDragEnter={handleShellControlDragBoundary}
                onDragOver={handleShellControlDragBoundary}
                onDragLeave={handleShellControlDragBoundary}
                onDrop={handleShellControlDragBoundary}
              >
                {isMobile ? (
                  <IconLayoutSidebar aria-hidden="true" className="size-5" />
                ) : (
                  <IconChevronCompactRight
                    aria-hidden="true"
                    className={cn(
                      "size-5 transition-transform duration-200",
                      showSidebar && "rotate-180"
                    )}
                  />
                )}
              </Button>
            }
          />
        </div>

        <div
          data-testid="dashboard-content-pane"
          className="relative flex min-h-0 min-w-0 flex-1 flex-col"
          onDrop={onFileDrop}
          onDragOver={onDragOver}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
        >
          {isDragging ? (
            <div className="flex h-full items-center justify-center bg-black/50 text-2xl text-white">
              drop file here
            </div>
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  )
}
