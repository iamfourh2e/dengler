import { Link, Outlet, useNavigate } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import {
  CheckSquare,
  Compass,
  Globe,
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
import { useLocale } from "@/lib/i18n"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"

export function AdminLayout() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { locale, toggleLocale } = useLocale()
  const isKm = locale === "km"
  const { data: me, isLoading } = useMe()
  const isAuthorized = me && (me.role === "USER_ROLE_ADMIN" || me.role === "USER_ROLE_APPROVER")
  const { data: subs } = useSubmissions(
    { status: "SUBMISSION_STATUS_PENDING", pageSize: 1 },
    Boolean(isAuthorized)
  )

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
    <div className="grid min-h-dvh grid-cols-1 bg-background md:grid-cols-[240px_1fr] lg:grid-cols-[260px_1fr]">
      <aside className="flex flex-col border-b bg-card/60 p-3 md:border-r md:border-b-0 md:p-4">
        <div className="flex items-center justify-between gap-2.5 px-1 py-1 md:px-2">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-2xl bg-primary text-primary-foreground md:size-9">
              <Compass className="size-4 md:size-5" />
            </div>
            <div>
              <p className="text-sm font-semibold">Dengler Admin</p>
              <p className="text-xs text-muted-foreground">
                {isKm ? "គ្រប់គ្រងសុវត្ថិភាព" : "Safety Operations"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 md:hidden">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full px-2.5 text-xs"
              onClick={toggleLocale}
            >
              <Globe className="mr-1 size-3.5" />
              {isKm ? "EN" : "ខ្មែរ"}
            </Button>
            <Button variant="outline" size="sm" onClick={handleLogout}>
              <LogOut className="mr-1 size-3.5" />
              {isKm ? "ចាកចេញ" : "Sign Out"}
            </Button>
          </div>
        </div>

        <Separator className="my-2.5 md:my-4" />

        <nav className="flex flex-row gap-1.5 overflow-x-auto pb-1 md:flex-1 md:flex-col md:gap-0 md:space-y-1 md:overflow-visible md:pb-0">
          <Link
            to="/admin/approvals"
            className="flex shrink-0 items-center justify-between gap-2 rounded-2xl px-3 py-2 text-xs font-medium transition hover:bg-muted sm:text-sm [&.active]:bg-primary [&.active]:text-primary-foreground"
          >
            <span className="flex items-center gap-2">
              <CheckSquare className="size-4" />
              {isKm ? "ជួរត្រួតពិនិត្យ" : "Approval Queue"}
            </span>
            {pendingCount > 0 && (
              <Badge variant="destructive" className="min-h-5 min-w-5 justify-center px-1.5 text-[11px]">
                {pendingCount}
              </Badge>
            )}
          </Link>

          <Link
            to="/admin/checkpoints"
            className="flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-xs font-medium transition hover:bg-muted sm:text-sm [&.active]:bg-primary [&.active]:text-primary-foreground"
          >
            <MapPin className="size-4" />
            {isKm ? "ចំណុចទីតាំង" : "Checkpoints"}
          </Link>

          <Link
            to="/admin/safety-zones"
            className="flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-xs font-medium transition hover:bg-muted sm:text-sm [&.active]:bg-primary [&.active]:text-primary-foreground"
          >
            <ShieldAlert className="size-4" />
            {isKm ? "តំបន់សុវត្ថិភាព" : "Safety Zones"}
          </Link>

          {me?.role === "USER_ROLE_ADMIN" && (
            <Link
              to="/admin/users"
              className="flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-xs font-medium transition hover:bg-muted sm:text-sm [&.active]:bg-primary [&.active]:text-primary-foreground"
            >
              <Users className="size-4" />
              {isKm ? "អ្នកប្រើប្រាស់" : "Users"}
            </Link>
          )}

          <Separator className="my-3 hidden md:block" />

          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-xs text-muted-foreground transition hover:bg-muted hover:text-foreground sm:text-sm"
          >
            <MapIcon className="size-4" />
            {isKm ? "ផែនទីសាធារណៈ" : "Public Explorer Map"}
          </Link>

          <button
            type="button"
            onClick={toggleLocale}
            className="hidden items-center justify-between gap-2 rounded-2xl px-3 py-2 text-left text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground sm:text-sm md:flex"
          >
            <span className="flex items-center gap-2">
              <Globe className="size-4" />
              {isKm ? "ភាសា: ខ្មែរ" : "Language: English"}
            </span>
            <Badge variant="outline" className="text-[10.5px]">
              {isKm ? "EN" : "ខ្មែរ"}
            </Badge>
          </button>
        </nav>

        <div className="mt-4 hidden space-y-3 rounded-3xl border bg-background/70 p-3 md:block">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{me.display_name}</p>
            <p className="truncate text-xs text-muted-foreground">{me.email}</p>
            <Badge variant="secondary" className="mt-1.5 text-[11px]">
              {formatEnumLabel(me.role)}
            </Badge>
          </div>
          <Button variant="outline" size="sm" className="w-full" onClick={handleLogout}>
            <LogOut className="mr-1.5 size-3.5" />
            {isKm ? "ចាកចេញ" : "Sign Out"}
          </Button>
        </div>
      </aside>

      <main className="min-w-0 p-3 sm:p-4 md:p-6">
        <Outlet />
      </main>
    </div>
  )
}
