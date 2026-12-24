import * as React from "react"
import { cn } from "cn"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

export interface ModalReactProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: React.ReactNode
  subtitle?: React.ReactNode
  icon?: React.ReactNode
  header?: React.ReactNode
  footer?: React.ReactNode
  showClose?: boolean
  closeOnBackdrop?: boolean
  closeOnEsc?: boolean
  disabled?: boolean
  maxWidthClass?: string
  panelClassName?: string
  bodyClassName?: string
  headerClassName?: string
  footerClassName?: string
  children: React.ReactNode
}

export function ModalReact({
  open,
  onOpenChange,
  title,
  subtitle,
  icon,
  header,
  footer,
  showClose = true,
  closeOnBackdrop = true,
  closeOnEsc = true,
  disabled = false,
  maxWidthClass = "sm:max-w-md",
  panelClassName = "",
  bodyClassName = "",
  headerClassName = "",
  footerClassName = "",
  children,
}: ModalReactProps) {
  const handleOpenChange = (next: boolean) => {
    if (!next && disabled) return
    onOpenChange(next)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      disablePointerDismissal={disabled || !closeOnBackdrop}
    >
      <DialogContent
        showCloseButton={showClose && !disabled}
        onKeyDown={(e) => {
          if (e.key === "Escape" && (disabled || !closeOnEsc)) {
            e.preventDefault()
          }
        }}
        className={cn(
          "flex max-h-[90dvh] flex-col gap-0 overflow-hidden bg-popover/95 p-0 backdrop-blur-xl",
          maxWidthClass,
          panelClassName
        )}
      >
        {(header || title || subtitle) && (
          <DialogHeader
            className={cn(
              "shrink-0 border-b border-border/70 px-6 py-4 pr-14",
              headerClassName
            )}
          >
            {header ?? (
              <div className="flex min-w-0 items-center gap-3">
                {icon && <div className="shrink-0">{icon}</div>}
                <div className="min-w-0 flex-1">
                  {title && (
                    <DialogTitle className="truncate text-base font-semibold">
                      {title}
                    </DialogTitle>
                  )}
                  {subtitle && (
                    <DialogDescription className="mt-0.5 line-clamp-2 text-xs">
                      {subtitle}
                    </DialogDescription>
                  )}
                </div>
              </div>
            )}
          </DialogHeader>
        )}

        <div
          className={cn("min-h-0 flex-1 overflow-y-auto p-6", bodyClassName)}
        >
          {children}
        </div>

        {footer && (
          <DialogFooter
            className={cn(
              "shrink-0 flex-row items-center justify-end gap-2 border-t border-border/70 bg-muted/30 px-6 py-4",
              footerClassName
            )}
          >
            {footer}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
