import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from "@tanstack/react-router"
import { AdminLayout } from "@/features/admin/AdminLayout"
import { ApprovalsPage } from "@/features/admin/ApprovalsPage"
import { CheckpointsPage } from "@/features/admin/CheckpointsPage"
import { SafetyZonesPage } from "@/features/admin/SafetyZonesPage"
import { UsersPage } from "@/features/admin/UsersPage"
import { LoginPage } from "@/features/auth/LoginPage"
import { ExplorerPage } from "@/features/explorer/ExplorerPage"

const rootRoute = createRootRoute({
  component: () => <Outlet />,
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
