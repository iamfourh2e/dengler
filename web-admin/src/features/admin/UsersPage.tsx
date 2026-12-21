import { useMemo, useState } from "react"
import { Search, ShieldCheck, UserCheck, UserX, Users } from "lucide-react"
import { useAdminUsers, useMe, useUpdateUser } from "@/api/queries"
import type { UserRole } from "@/api/types"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { t, useLocale } from "@/lib/i18n"
import { USER_ROLE_OPTIONS, enumLabel } from "@/lib/labels"

export function UsersPage() {
  const { locale } = useLocale()
  const { data: me } = useMe()
  const isAdmin = me?.role === "USER_ROLE_ADMIN"
  const { data: users = [], isLoading, error } = useAdminUsers(Boolean(isAdmin))
  const updateUser = useUpdateUser()

  const [search, setSearch] = useState("")
  const [roleFilter, setRoleFilter] = useState<string>("ALL")
  const [feedback, setFeedback] = useState<string | null>(null)

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase()
    return users.filter((u) => {
      if (roleFilter !== "ALL" && u.role !== roleFilter) return false
      if (q) {
        const hay = `${u.display_name} ${u.email}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [users, search, roleFilter])

  if (!isAdmin) {
    return (
      <div className="p-6">
        <Alert variant="destructive" className="max-w-lg rounded-2xl">
          <AlertDescription>{t(locale, "usersAdminRequired")}</AlertDescription>
        </Alert>
      </div>
    )
  }

  const handleRoleChange = async (userId: string, role: UserRole) => {
    setFeedback(null)
    try {
      await updateUser.mutateAsync({ id: userId, role })
      setFeedback(t(locale, "usersRoleUpdated"))
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : t(locale, "usersRoleUpdateFailed")
      )
    }
  }

  const handleToggleActive = async (userId: string, nextActive: boolean) => {
    setFeedback(null)
    try {
      await updateUser.mutateAsync({ id: userId, is_active: nextActive })
      setFeedback(t(locale, nextActive ? "usersReactivated" : "usersSuspended"))
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : t(locale, "usersStatusUpdateFailed")
      )
    }
  }

  const dateLocale = locale === "km" ? "km-KH" : "en-US"

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Users className="size-6 text-primary" />
            {t(locale, "usersTitle")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(locale, "usersSubtitle", { count: users.length })}
          </p>
        </div>
      </div>

      {feedback && (
        <Alert className="rounded-2xl">
          <AlertDescription className="text-xs">{feedback}</AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive" className="rounded-2xl">
          <AlertDescription className="text-xs">
            {error instanceof Error
              ? error.message
              : t(locale, "usersFailedLoad")}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">
                {t(locale, "usersDirectory")}
              </CardTitle>
              <CardDescription>
                {t(locale, "usersDirectoryDesc")}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t(locale, "usersSearchPlaceholder")}
                  className="pl-9"
                />
              </div>
              <Select
                value={roleFilter}
                onValueChange={(v) => setRoleFilter(v ?? "ALL")}
              >
                <SelectTrigger className="w-40">
                  <SelectValue>
                    {roleFilter === "ALL"
                      ? t(locale, "usersAllRoles")
                      : enumLabel(roleFilter, locale)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">
                    {t(locale, "usersAllRoles")}
                  </SelectItem>
                  {USER_ROLE_OPTIONS.map((role) => (
                    <SelectItem key={role.value} value={role.value}>
                      {t(locale, role.key)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t(locale, "usersLoading")}
            </p>
          ) : filteredUsers.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t(locale, "usersNoMatch")}
            </p>
          ) : (
            <div className="divide-y">
              {filteredUsers.map((u) => {
                const isSelf = me?.id === u.id
                const isGuest = u.email.endsWith("@guest.dengler.local")
                return (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">
                          {u.display_name || t(locale, "usersUnnamed")}
                        </span>
                        {isSelf && (
                          <Badge variant="secondary" className="text-[10px]">
                            {t(locale, "usersYou")}
                          </Badge>
                        )}
                        {isGuest && (
                          <Badge variant="outline" className="text-[10px]">
                            {t(locale, "guest")}
                          </Badge>
                        )}
                        <Badge
                          variant={u.is_active ? "secondary" : "destructive"}
                          className="text-[10px]"
                        >
                          {t(
                            locale,
                            u.is_active ? "usersActive" : "usersSuspendedBadge"
                          )}
                        </Badge>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {u.email}
                        {u.created_at
                          ? ` · ${t(locale, "usersJoined", {
                              date: new Date(u.created_at).toLocaleDateString(
                                dateLocale
                              ),
                            })}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <Select
                        value={u.role}
                        disabled={isSelf || updateUser.isPending}
                        onValueChange={(v) => {
                          if (v) void handleRoleChange(u.id, v as UserRole)
                        }}
                      >
                        <SelectTrigger className="w-36">
                          <SelectValue>
                            <span className="inline-flex items-center gap-1.5">
                              <ShieldCheck className="size-3.5 text-muted-foreground" />
                              {enumLabel(u.role, locale)}
                            </span>
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {USER_ROLE_OPTIONS.map((role) => (
                            <SelectItem key={role.value} value={role.value}>
                              {t(locale, role.key)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Button
                        size="sm"
                        variant={u.is_active ? "outline" : "default"}
                        disabled={isSelf || updateUser.isPending}
                        onClick={() =>
                          void handleToggleActive(u.id, !u.is_active)
                        }
                      >
                        {u.is_active ? (
                          <>
                            <UserX className="mr-1.5 size-3.5" />
                            {t(locale, "usersSuspend")}
                          </>
                        ) : (
                          <>
                            <UserCheck className="mr-1.5 size-3.5" />
                            {t(locale, "usersActivate")}
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
