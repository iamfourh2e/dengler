import { useEffect } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider } from "@tanstack/react-router"
import { api } from "./api/client"
import { queryKeys } from "./api/queries"
import { initAnalytics, trackPageView } from "./lib/analytics"
import { consumeGoogleRedirectResult } from "./lib/firebase"
import { router } from "./router"

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})

export function App() {
  useEffect(() => {
    const splash = document.getElementById("app-splash")
    if (!splash) return
    const elapsed = typeof performance !== "undefined" ? performance.now() : 0
    const minDisplayMs = 450
    const delay = Math.max(0, minDisplayMs - elapsed)
    let removeTimer: number | undefined
    const hideTimer = window.setTimeout(() => {
      splash.classList.add("is-leaving")
      removeTimer = window.setTimeout(() => {
        splash.remove()
      }, 340)
    }, delay)
    return () => {
      window.clearTimeout(hideTimer)
      if (removeTimer !== undefined) window.clearTimeout(removeTimer)
    }
  }, [])

  useEffect(() => {
    initAnalytics()
    trackPageView(window.location.pathname + window.location.search)
    const unsubscribe = router.subscribe("onResolved", (evt) => {
      trackPageView(evt.toLocation.href)
    })
    return () => {
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    let active = true
    void (async () => {
      const result = await consumeGoogleRedirectResult()
      if (!active || !result) return
      try {
        const res =
          result.intent === "link"
            ? await api.linkSocialAccount(result.idToken)
            : await api.googleSignIn(result.idToken)
        if (!active) return
        queryClient.setQueryData(queryKeys.me, res.user)
        if (result.intent === "login") {
          const dest =
            res.user.role === "USER_ROLE_ADMIN" ||
            res.user.role === "USER_ROLE_APPROVER"
              ? "/admin/approvals"
              : "/"
          await router.navigate({ to: dest })
        }
      } catch (err) {
        console.error(
          "Failed to complete Google redirect sign-in with backend:",
          err
        )
      }
    })()
    return () => {
      active = false
    }
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

export default App
