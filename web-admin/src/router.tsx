import { lazy, Suspense } from "react"
import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from "@tanstack/react-router"
import { ExplorerPage } from "@/features/explorer/ExplorerPage"
import { t, useLocale } from "@/lib/i18n"

const LoginPage = lazy(() =>
  import("@/features/auth/LoginPage").then((m) => ({ default: m.LoginPage }))
)
const AdminLayout = lazy(() =>
  import("@/features/admin/AdminLayout").then((m) => ({
    default: m.AdminLayout,
  }))
)
const ApprovalsPage = lazy(() =>
  import("@/features/admin/ApprovalsPage").then((m) => ({
    default: m.ApprovalsPage,
  }))
)
const CheckpointsPage = lazy(() =>
  import("@/features/admin/CheckpointsPage").then((m) => ({
    default: m.CheckpointsPage,
  }))
)
const SafetyZonesPage = lazy(() =>
  import("@/features/admin/SafetyZonesPage").then((m) => ({
    default: m.SafetyZonesPage,
  }))
)
const UsersPage = lazy(() =>
  import("@/features/admin/UsersPage").then((m) => ({ default: m.UsersPage }))
)

function RouteFallback() {
  const { locale } = useLocale()
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-background text-foreground">
      <div className="relative flex size-12 items-center justify-center">
        <span className="absolute inset-0 animate-spin rounded-2xl border-2 border-transparent border-t-emerald-500 border-r-blue-500" />
        <img
          src="/icons/icon-192.png"
          alt="Dengler"
          className="size-9 rounded-xl shadow-sm"
        />
      </div>
      <span className="text-xs font-medium text-muted-foreground">
        {t(locale, "loading")}
      </span>
    </div>
  )
}

const rootRoute = createRootRoute({
  component: () => (
    <Suspense fallback={<RouteFallback />}>
      <Outlet />
    </Suspense>
  ),
})

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: ExplorerPage,
})

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: LoginPage,
})

const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin",
  component: AdminLayout,
})

const adminIndexRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/admin/approvals" })
  },
})

const adminApprovalsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: "/approvals",
  component: ApprovalsPage,
})

const adminCheckpointsRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: "/checkpoints",
  component: CheckpointsPage,
})

const adminSafetyZonesRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: "/safety-zones",
  component: SafetyZonesPage,
})

const adminUsersRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: "/users",
  component: UsersPage,
})

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  adminRoute.addChildren([
    adminIndexRoute,
    adminApprovalsRoute,
    adminCheckpointsRoute,
    adminSafetyZonesRoute,
    adminUsersRoute,
  ]),
])

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
})

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
}
