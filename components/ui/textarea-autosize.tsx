import { cn } from "@/lib/utils"
import { FC } from "react"
import ReactTextareaAutosize, {
  type TextareaAutosizeProps as ReactTextareaAutosizeProps
} from "react-textarea-autosize"

interface TextareaAutosizeProps
  extends Omit<
    ReactTextareaAutosizeProps,
    | "value"
    | "onKeyDown"
    | "onPaste"
    | "onCompositionStart"
    | "onCompositionEnd"
  > {
  value: string
  onValueChange: (value: string) => void

  textareaRef?: React.RefObject<HTMLTextAreaElement>
  className?: string

  placeholder?: string
  minRows?: number
  maxRows?: number
  maxLength?: number
  onKeyDown?: (event: React.KeyboardEvent) => void
  onPaste?: (event: React.ClipboardEvent) => void
  onCompositionStart?: (event: React.CompositionEvent) => void
  onCompositionEnd?: (event: React.CompositionEvent) => void
}

export const TextareaAutosize: FC<TextareaAutosizeProps> = ({
  value,
  onValueChange,
  textareaRef,
  className,
  placeholder = "",
  minRows = 1,
  maxRows = 6,
  maxLength,
  onKeyDown = () => {},
  onPaste = () => {},
  onCompositionStart = () => {},
  onCompositionEnd = () => {},
  onChange,
  ...props
}) => {
  return (
    <ReactTextareaAutosize
      ref={textareaRef}
      className={cn(
        "border-input bg-card text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring disabled:bg-muted flex w-full resize-none rounded-md border px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
        className
      )}
      minRows={minRows}
      maxRows={minRows > maxRows ? minRows : maxRows}
      placeholder={placeholder}
      value={value}
      maxLength={maxLength}
      onChange={event => {
        onValueChange(event.target.value)
        onChange?.(event)
      }}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      onCompositionStart={onCompositionStart}
      onCompositionEnd={onCompositionEnd}
      {...props}
    />
  )
}
