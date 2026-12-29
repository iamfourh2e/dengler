import { Link, Outlet, useNavigate } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import {
  CheckSquare,
  LogOut,
  MapPin,
  ShieldAlert,
  Users,
  Map as MapIcon,
} from "lucide-react"
import { api } from "@/api/client"
import { queryKeys, useMe, useSubmissions } from "@/api/queries"
import { enumLabel } from "@/lib/labels"
import { signOutFirebase } from "@/lib/firebase"
import { t, useLocale } from "@/lib/i18n"
import { LanguageChanger } from "@/components/LanguageChanger"
import { ThemeChanger } from "@/components/ThemeChanger"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"

export function AdminLayout() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { locale } = useLocale()
  const { data: me, isLoading } = useMe()
  const isAuthorized =
    me && (me.role === "USER_ROLE_ADMIN" || me.role === "USER_ROLE_APPROVER")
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
      <div className="flex h-dvh items-center justify-center pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-sm text-muted-foreground">
        {t(locale, "adminCheckingSession")}
      </div>
    )
  }

  if (!isAuthorized) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center">
        <h2 className="text-lg font-semibold">
          {t(locale, "adminAuthRequired")}
        </h2>
        <p className="max-w-sm text-sm text-muted-foreground">
          {t(locale, "adminAuthRequiredDesc")}
        </p>
        <div className="flex gap-2">
          <Link to="/login">
            <Button>{t(locale, "signIn")}</Button>
          </Link>
          <Link to="/">
            <Button variant="outline">{t(locale, "backToMap")}</Button>
          </Link>
        </div>
      </div>
    )
  }

  const pendingCount = subs?.pending_count ?? 0

  return (
    <div className="grid min-h-dvh grid-cols-1 bg-background md:h-dvh md:grid-cols-[240px_1fr] md:overflow-hidden lg:grid-cols-[260px_1fr]">
      <aside className="flex flex-col border-b bg-card/60 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-3 pl-[max(0.75rem,env(safe-area-inset-left))] md:h-dvh md:overflow-y-auto md:border-r md:border-b-0 md:pt-[max(1rem,env(safe-area-inset-top))] md:pr-4 md:pb-[max(1rem,env(safe-area-inset-bottom))] md:pl-[max(1rem,env(safe-area-inset-left))]">
        <div className="flex items-center justify-between gap-2.5 px-1 py-1 md:px-2">
          <div className="flex items-center gap-2.5">
            <img
              src="/icons/icon-192.png"
              alt="Dengler"
              className="size-8 shrink-0 rounded-xl shadow-sm md:size-9"
            />
            <div>
              <p className="text-sm font-semibold">
                {t(locale, "denglerAdmin")}
              </p>
              <p className="text-xs text-muted-foreground">
                {t(locale, "safetyOperations")}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 md:hidden">
            <LanguageChanger variant="compact" />
            <ThemeChanger variant="compact" />
            <Button variant="outline" size="sm" onClick={handleLogout}>
              <LogOut className="mr-1 size-3.5" />
              {t(locale, "signOut")}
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
              {t(locale, "approvalQueue")}
            </span>
            {pendingCount > 0 && (
              <Badge
                variant="destructive"
                className="min-h-5 min-w-5 justify-center px-1.5 text-[11px]"
              >
                {pendingCount}
              </Badge>
            )}
          </Link>

          <Link
            to="/admin/checkpoints"
            className="flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-xs font-medium transition hover:bg-muted sm:text-sm [&.active]:bg-primary [&.active]:text-primary-foreground"
          >
            <MapPin className="size-4" />
            {t(locale, "navCheckpoints")}
          </Link>

          <Link
            to="/admin/safety-zones"
            className="flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-xs font-medium transition hover:bg-muted sm:text-sm [&.active]:bg-primary [&.active]:text-primary-foreground"
          >
            <ShieldAlert className="size-4" />
            {t(locale, "navSafetyZones")}
          </Link>

          {me?.role === "USER_ROLE_ADMIN" && (
            <Link
              to="/admin/users"
              className="flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-xs font-medium transition hover:bg-muted sm:text-sm [&.active]:bg-primary [&.active]:text-primary-foreground"
            >
              <Users className="size-4" />
              {t(locale, "navUsers")}
            </Link>
          )}

          <Separator className="my-3 hidden md:block" />

          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 text-xs text-muted-foreground transition hover:bg-muted hover:text-foreground sm:text-sm"
          >
            <MapIcon className="size-4" />
            {t(locale, "publicExplorerMap")}
          </Link>

          <div className="hidden flex-col gap-1 md:flex">
            <LanguageChanger variant="sidebar" />
            <ThemeChanger variant="sidebar" />
          </div>
        </nav>

        <div className="mt-4 hidden space-y-3 rounded-3xl border bg-background/70 p-3 md:block">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{me.display_name}</p>
            <p className="truncate text-xs text-muted-foreground">{me.email}</p>
            <Badge variant="secondary" className="mt-1.5 text-[11px]">
              {enumLabel(me.role, locale)}
            </Badge>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={handleLogout}
          >
            <LogOut className="mr-1.5 size-3.5" />
            {t(locale, "signOut")}
          </Button>
        </div>
      </aside>

      <main className="min-w-0 pt-3 pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] sm:pt-3 sm:pr-[max(1rem,env(safe-area-inset-right))] sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] md:flex md:h-dvh md:flex-col md:overflow-hidden md:p-4 md:pt-[max(1rem,env(safe-area-inset-top))] md:pr-[max(1rem,env(safe-area-inset-right))] md:pb-[max(1rem,env(safe-area-inset-bottom))] lg:p-5">
        <Outlet />
      </main>
    </div>
  )
}
