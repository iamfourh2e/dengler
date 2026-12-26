import { Globe } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { t, useLocale } from "@/lib/i18n"

export interface LanguageChangerProps {
  variant?: "navbar" | "compact" | "sidebar"
  className?: string
}

export function LanguageChanger({
  variant = "navbar",
  className = "",
}: LanguageChangerProps) {
  const { locale, toggleLocale } = useLocale()
  const isKm = locale === "km"

  if (variant === "sidebar") {
    const uiLang = isKm ? t(locale, "langKhmer") : t(locale, "langEnglish")
    return (
      <button
        type="button"
        onClick={toggleLocale}
        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-2xl px-3 py-2 text-left text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground sm:text-sm ${className}`}
      >
        <span className="flex items-center gap-2">
          <Globe className="size-4" />
          {t(locale, "languageLabel")}: {uiLang}
        </span>
        <Badge variant="outline" className="text-[10.5px]">
          {isKm ? t(locale, "langCodeEn") : t(locale, "langCodeKm")}
        </Badge>
      </button>
    )
  }

  if (variant === "compact") {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={`rounded-full px-2.5 text-xs ${className}`}
        onClick={toggleLocale}
      >
        <Globe className="mr-1 size-3.5" />
        {isKm ? t(locale, "langCodeEn") : t(locale, "langCodeKm")}
      </Button>
    )
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={`h-8 shrink-0 rounded-full px-2 text-xs sm:h-9 sm:px-2.5 lg:px-3 ${className}`}
      onClick={toggleLocale}
    >
      <Globe className="size-3.5 sm:mr-1" />
      <span className="ml-1 sm:ml-0">{t(locale, "langToggle")}</span>
    </Button>
  )
}
