import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import App from "./App.tsx"
import { ThemeProvider } from "@/components/theme-provider.tsx"

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => {
        const sendAssets = (worker: ServiceWorker | null) => {
          if (!worker) return
          const urls = new Set<string>([
            "/",
            "/index.html",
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
        void navigator.serviceWorker.ready.then((readyReg) =>
          sendAssets(readyReg.active)
        )
      })
      .catch(() => {
        // Ignore registration failure in unsupported contexts
      })
  })
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>
)
