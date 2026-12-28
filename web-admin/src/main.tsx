import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { registerSW } from "virtual:pwa-register"

import "./index.css"
import App from "./App.tsx"
import { ThemeProvider } from "@/components/theme-provider.tsx"

if (import.meta.env.DEV) {
  // Clean up any stale dev-sw.js so unbundled /src/main.tsx is never served when dev server stops
  if ("serviceWorker" in navigator) {
    void navigator.serviceWorker.getRegistrations().then((regs) => {
      for (const reg of regs) {
        if (reg.active?.scriptURL.includes("dev-sw")) {
          void reg.unregister()
        }
      }
    })
  }
} else {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, reg) {
      if (!reg) return
      const sendAssets = (worker: ServiceWorker | null) => {
        if (!worker) return
        const urls = new Set<string>([
          "/",
          "/index.html",
          "/offline.html",
          "/manifest.webmanifest",
        ])
        document
          .querySelectorAll<HTMLScriptElement>("script[src]")
          .forEach((el) => {
            if (el.src) urls.add(el.src)
          })
        document
          .querySelectorAll<HTMLLinkElement>(
            'link[rel="stylesheet"][href], link[rel="modulepreload"][href]'
          )
          .forEach((el) => {
            if (el.href) urls.add(el.href)
          })
        worker.postMessage({ type: "PRECACHE_URLS", urls: Array.from(urls) })
      }
      sendAssets(reg.active || reg.waiting || reg.installing)
      if ("serviceWorker" in navigator) {
        void navigator.serviceWorker.ready.then((readyReg) =>
          sendAssets(readyReg.active)
        )
      }
    },
  })
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>
)
