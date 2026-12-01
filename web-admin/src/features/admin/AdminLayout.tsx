import { Link, Outlet, useNavigate } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import {
  CheckSquare,
  Compass,
  LogOut,
  MapPin,
  ShieldAlert,
  Users,
  Map as MapIcon,
} from "lucide-react"
import { api } from "@/api/client"
import { queryKeys, useMe, useSubmissions } from "@/api/queries"
import { formatEnumLabel } from "@/api/types"
import { signOutFirebase } from "@/lib/firebase"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"

export function AdminLayout() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data: me, isLoading } = useMe()
  const isAuthorized = me && (me.role === "USER_ROLE_ADMIN" || me.role === "USER_ROLE_APPROVER")
  const { data: subs } = useSubmissions("SUBMISSION_STATUS_PENDING", Boolean(isAuthorized))

  const handleLogout = async () => {
    await Promise.allSettled([api.logout(), signOutFirebase()])
    qc.setQueryData(queryKeys.me, null)
    await navigate({ to: "/login" })
  }

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center text-sm text-muted-foreground">
        Checking session...
      </div>
    )
  }

  if (!isAuthorized) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 p-6 text-center">
        <h2 className="text-lg font-semibold">Authorized Reviewer or Admin Required</h2>
        <p className="max-w-sm text-sm text-muted-foreground">
          Please sign in with an <code>APPROVER</code> or <code>ADMIN</code> account to access the Dengler operations console.
        </p>
        <div className="flex gap-2">
          <Link to="/login">
            <Button>Sign In</Button>
          </Link>
          <Link to="/">
            <Button variant="outline">Back to Map</Button>
          </Link>
        </div>
      </div>
    )
  }

  const pendingCount = subs?.pending_count ?? 0

  return (
    <div className="grid min-h-screen grid-cols-1 bg-background md:grid-cols-[260px_1fr]">
      <aside className="flex flex-col border-r bg-card/60 p-4">
        <div className="flex items-center gap-2.5 px-2 py-1">
          <div className="flex size-9 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <Compass className="size-5" />
          </div>
          <div>
            <p className="text-sm font-semibold">Dengler Admin</p>
            <p className="text-xs text-muted-foreground">Safety Operations</p>
          </div>
        </div>

        <Separator className="my-4" />

        <nav className="flex-1 space-y-1">
          <Link
            to="/admin/approvals"
            className="flex items-center justify-between rounded-2xl px-3 py-2 text-sm font-medium transition hover:bg-muted [&.active]:bg-primary [&.active]:text-primary-foreground"
          >
            <span className="flex items-center gap-2.5">
              <CheckSquare className="size-4" />
              Approval Queue
            </span>
            {pendingCount > 0 && (
              <Badge variant="destructive" className="h-5 min-w-5 justify-center px-1.5 text-[11px]">
                {pendingCount}
              </Badge>
            )}
          </Link>

          <Link
            to="/admin/checkpoints"
            className="flex items-center gap-2.5 rounded-2xl px-3 py-2 text-sm font-medium transition hover:bg-muted [&.active]:bg-primary [&.active]:text-primary-foreground"
          >
            <MapPin className="size-4" />
            Checkpoints
          </Link>

          <Link
            to="/admin/safety-zones"
            className="flex items-center gap-2.5 rounded-2xl px-3 py-2 text-sm font-medium transition hover:bg-muted [&.active]:bg-primary [&.active]:text-primary-foreground"
          >
            <ShieldAlert className="size-4" />
            Safety Zones
          </Link>

          {me?.role === "USER_ROLE_ADMIN" && (
            <Link
              to="/admin/users"
              className="flex items-center gap-2.5 rounded-2xl px-3 py-2 text-sm font-medium transition hover:bg-muted [&.active]:bg-primary [&.active]:text-primary-foreground"
            >
              <Users className="size-4" />
              Users
            </Link>
          )}

          <Separator className="my-3" />

          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-2xl px-3 py-2 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <MapIcon className="size-4" />
            Public Explorer Map
          </Link>
        </nav>

        <div className="mt-4 space-y-3 rounded-3xl border bg-background/70 p-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{me.display_name}</p>
            <p className="truncate text-xs text-muted-foreground">{me.email}</p>
            <Badge variant="secondary" className="mt-1.5 text-[11px]">
              {formatEnumLabel(me.role)}
            </Badge>
          </div>
          <Button variant="outline" size="sm" className="w-full" onClick={handleLogout}>
            <LogOut className="mr-1.5 size-3.5" />
            Sign Out
          </Button>
        </div>
      </aside>

      <main className="min-w-0 p-6">
        <Outlet />
      </main>
    </div>
  )
}
