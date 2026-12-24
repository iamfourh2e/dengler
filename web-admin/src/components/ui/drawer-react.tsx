import * as React from "react"
import { cn } from "cn"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"

export type DrawerPlacement =
  "bottom" | "top" | "start" | "end" | "left" | "right"

export interface DrawerReactProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  placement?: DrawerPlacement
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

function normalizePlacement(
  placement: DrawerPlacement
): "bottom" | "top" | "left" | "right" {
  if (placement === "start" || placement === "left") return "left"
  if (placement === "end" || placement === "right") return "right"
  if (placement === "top") return "top"
  return "bottom"
}

export function DrawerReact({
  open,
  onOpenChange,
  placement = "bottom",
  title,
  subtitle,
  icon,
  header,
  footer,
  showClose = true,
  closeOnBackdrop = true,
  closeOnEsc = true,
  disabled = false,
  maxWidthClass = "",
  panelClassName = "",
  bodyClassName = "",
  headerClassName = "",
  footerClassName = "",
  children,
}: DrawerReactProps) {
  const side = normalizePlacement(placement)

  const sideClasses =
    side === "bottom"
      ? "max-h-[92dvh] rounded-t-3xl border-t border-x-0 border-b-0"
      : side === "top"
        ? "max-h-[92dvh] rounded-b-3xl border-b border-x-0 border-t-0"
        : side === "left"
          ? "w-full max-w-sm sm:max-w-md rounded-r-3xl"
          : "w-full max-w-sm sm:max-w-md rounded-l-3xl"

  const handleOpenChange = (next: boolean) => {
    if (!next && disabled) return
    onOpenChange(next)
  }

  return (
    <Sheet
      open={open}
      onOpenChange={handleOpenChange}
      disablePointerDismissal={disabled || !closeOnBackdrop}
    >
      <SheetContent
        side={side}
        showCloseButton={showClose && !disabled}
        onKeyDown={(e) => {
          if (e.key === "Escape" && (disabled || !closeOnEsc)) {
            e.preventDefault()
          }
        }}
        className={cn(
          "flex flex-col gap-0 overflow-hidden bg-popover/95 p-0 backdrop-blur-xl",
          sideClasses,
          maxWidthClass,
          panelClassName
        )}
      >
        {side === "bottom" && (
          <div className="flex shrink-0 justify-center pt-2.5 pb-1">
            <div className="h-1 w-10 rounded-full bg-muted-foreground/25" />
          </div>
        )}

        {(header || title || subtitle) && (
          <SheetHeader
            className={cn(
              "shrink-0 border-b border-border/70 px-5 py-3.5 pr-12",
              headerClassName
            )}
          >
            {header ?? (
              <div className="flex min-w-0 items-center gap-3">
                {icon && <div className="shrink-0">{icon}</div>}
                <div className="min-w-0 flex-1">
                  {title && (
                    <SheetTitle className="truncate text-base font-semibold">
                      {title}
                    </SheetTitle>
                  )}
                  {subtitle && (
                    <SheetDescription className="mt-0.5 line-clamp-2 text-xs">
                      {subtitle}
                    </SheetDescription>
                  )}
                </div>
              </div>
            )}
          </SheetHeader>
        )}

        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto px-5 py-4",
            bodyClassName
          )}
        >
          {children}
        </div>

        {footer && (
          <SheetFooter
            className={cn(
              "mt-0 shrink-0 flex-row items-center justify-end gap-2 border-t border-border/70 bg-muted/30 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]",
              footerClassName
            )}
          >
            {footer}
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}
