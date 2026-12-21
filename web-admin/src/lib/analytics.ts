declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
  }
}

const GA_MEASUREMENT_ID = (
  (import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined) ||
  (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string | undefined) ||
  ""
).trim()

let initialized = false

/** Initializes Google Analytics 4 (gtag.js) when a G-XXXXXXXXXX measurement ID is configured. */
export function initAnalytics(): void {
  if (initialized || !GA_MEASUREMENT_ID || typeof window === "undefined") return
  initialized = true

  window.dataLayer = window.dataLayer || []
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args)
  }

  const script = document.createElement("script")
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`
  document.head.appendChild(script)

  window.gtag("js", new Date())
  window.gtag("config", GA_MEASUREMENT_ID, { send_page_view: false })
}

/** Records a SPA page view in Google Analytics 4. */
export function trackPageView(path: string): void {
  if (!GA_MEASUREMENT_ID || typeof window === "undefined" || !window.gtag)
    return
  window.gtag("event", "page_view", {
    page_path: path,
    page_location: window.location.href,
    page_title: document.title,
  })
}

/** Records a custom Google Analytics 4 event. */
export function trackEvent(
  name: string,
  params?: Record<string, unknown>
): void {
  if (!GA_MEASUREMENT_ID || typeof window === "undefined" || !window.gtag)
    return
  window.gtag("event", name, params)
}
