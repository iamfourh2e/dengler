import { useEffect, useRef, useState } from "react"
import { Check, Monitor, Moon, Sun } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useTheme } from "@/components/theme-provider"
import { t, useLocale, type TranslationKey } from "@/lib/i18n"

type ThemeOption = "light" | "dark" | "system"

const THEME_OPTIONS: Array<{
  value: ThemeOption
  labelKey: TranslationKey
  Icon: typeof Sun
}> = [
  { value: "light", labelKey: "themeLight", Icon: Sun },
  { value: "dark", labelKey: "themeDark", Icon: Moon },
  { value: "system", labelKey: "themeSystem", Icon: Monitor },
]

export interface ThemeChangerProps {
  variant?: "navbar" | "compact" | "sidebar"
  className?: string
}

export function ThemeChanger({
  variant = "navbar",
  className = "",
}: ThemeChangerProps) {
  const { theme, setTheme } = useTheme()
  const { locale } = useLocale()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("touchstart", onPointerDown, { passive: true })
    window.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("touchstart", onPointerDown)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  const currentOpt =
    THEME_OPTIONS.find((o) => o.value === theme) ?? THEME_OPTIONS[2]
  const CurrentIcon = currentOpt.Icon

  if (variant === "sidebar") {
    return (
      <div className={`space-y-1.5 px-3 py-2 ${className}`}>
        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <CurrentIcon className="size-4" />
          <span>{t(locale, "themeLabel")}</span>
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-2xl border bg-muted/40 p-1">
          {THEME_OPTIONS.map(({ value, labelKey, Icon }) => {
            const active = theme === value
            return (
              <button
                key={value}
                type="button"
                onClick={() => setTheme(value)}
                className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-medium transition ${
                  active
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title={t(locale, labelKey)}
                aria-pressed={active}
              >
                <Icon className="size-3.5 shrink-0" />
                <span className="truncate">{t(locale, labelKey)}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div ref={containerRef} className={`relative shrink-0 ${className}`}>
      <Button
        type="button"
        variant={variant === "compact" ? "outline" : "ghost"}
        size="sm"
        className={
          variant === "compact"
            ? "h-8 rounded-full px-2.5 text-xs"
            : "h-8 shrink-0 rounded-full px-2 text-xs sm:h-9 sm:px-2.5"
        }
        onClick={() => setOpen((v) => !v)}
        title={t(locale, "themeLabel")}
        aria-label={t(locale, "themeLabel")}
        aria-expanded={open}
      >
        <CurrentIcon className="size-3.5" />
        <span className="ml-1 hidden xl:inline">
          {t(locale, currentOpt.labelKey)}
        </span>
      </Button>

      {open && (
        <div
          role="menu"
          className="absolute top-full right-0 z-50 mt-1.5 w-36 overflow-hidden rounded-2xl border border-border/70 bg-popover/95 p-1 text-xs text-popover-foreground shadow-xl ring-1 ring-black/5 backdrop-blur-xl dark:ring-white/10"
        >
          {THEME_OPTIONS.map(({ value, labelKey, Icon }) => {
            const active = theme === value
            return (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setTheme(value)
                  setOpen(false)
                }}
                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition ${
                  active
                    ? "bg-primary/10 font-semibold text-primary"
                    : "text-foreground hover:bg-muted"
                }`}
              >
                <span className="flex items-center gap-2">
                  <Icon className="size-3.5 shrink-0" />
                  <span>{t(locale, labelKey)}</span>
                </span>
                {active && <Check className="size-3.5 shrink-0 text-primary" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
