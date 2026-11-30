import React from "react"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger
} from "./tooltip"

export interface WithTooltipProps {
  display: React.ReactNode
  trigger: React.ReactNode

  delayDuration?: number
  side?: "left" | "right" | "top" | "bottom"
  asChild?: boolean
}

export const WithTooltip = React.forwardRef<
  HTMLButtonElement,
  WithTooltipProps & React.ComponentPropsWithoutRef<typeof TooltipTrigger>
>(
  (
    {
      display,
      trigger,
      delayDuration = 500,
      side = "right",
      asChild = false,
      ...props
    },
    ref
  ) => {
    return (
      <TooltipProvider delayDuration={delayDuration}>
        <Tooltip>
          <TooltipTrigger ref={ref} asChild={asChild} {...props}>
            {trigger}
          </TooltipTrigger>

          <TooltipContent side={side}>{display}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )
  }
)

WithTooltip.displayName = "WithTooltip"
