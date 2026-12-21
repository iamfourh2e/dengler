import { useEffect, useState } from "react"
import type { Locale } from "@/api/types"
import en from "@/locales/en.json"
import km from "@/locales/km.json"

export const LOCALE_STORAGE_KEY = "dengler_locale_v1"
const LOCALE_CHANGE_EVENT = "dengler-locale-change"

export function loadSavedLocale(): Locale {
  try {
    const v = localStorage.getItem(LOCALE_STORAGE_KEY)
    return v === "km" ? "km" : "en"
  } catch {
    return "en"
  }
}

export function saveLocale(locale: Locale): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    // ignore
  }
  if (typeof window !== "undefined") {
    document.documentElement.lang = locale
    window.dispatchEvent(
      new CustomEvent<Locale>(LOCALE_CHANGE_EVENT, { detail: locale })
    )
  }
}

export function useLocale() {
  const [locale, setLocaleState] = useState<Locale>(() => loadSavedLocale())

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  useEffect(() => {
    const onCustom = (e: Event) => {
      const next = (e as CustomEvent<Locale>).detail
      if (next === "en" || next === "km") {
        setLocaleState(next)
      }
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCALE_STORAGE_KEY) {
        setLocaleState(e.newValue === "km" ? "km" : "en")
      }
    }
    window.addEventListener(LOCALE_CHANGE_EVENT, onCustom)
    window.addEventListener("storage", onStorage)
    return () => {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onCustom)
      window.removeEventListener("storage", onStorage)
    }
  }, [])

  const setLocale = (next: Locale) => {
    setLocaleState(next)
    saveLocale(next)
  }

  const toggleLocale = () => {
    const next: Locale = locale === "en" ? "km" : "en"
    setLocale(next)
  }

  return { locale, setLocale, toggleLocale }
}

const dict: Record<Locale, Record<TranslationKey, string>> = { en, km }

export type TranslationKey = keyof typeof en

export type TranslationVars = Record<string, string | number>

/**
 * Translate a key for the active locale.
 * Optional `vars` interpolate `{name}` placeholders inside the translation.
 */
export function t(
  locale: Locale,
  key: TranslationKey,
  vars?: TranslationVars
): string {
  const template = dict[locale]?.[key] ?? dict.en[key] ?? key
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match
  )
}
