import { useMemo, useState } from "react"
import { Search, ShieldCheck, UserCheck, UserX, Users } from "lucide-react"
import { useAdminUsers, useMe, useUpdateUser } from "@/api/queries"
import type { UserRole } from "@/api/types"
import { AdminPaginationBar } from "@/components/AdminPaginationBar"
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
  const [pageSize, setPageSize] = useState<number>(100)
  const [page, setPage] = useState<number>(1)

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

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const pagedUsers = useMemo(
    () =>
      filteredUsers.slice(
        (currentPage - 1) * pageSize,
        currentPage * pageSize
      ),
    [filteredUsers, currentPage, pageSize]
  )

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
    <div className="flex flex-col space-y-3 md:h-full md:min-h-0">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight sm:text-2xl">
            <Users className="size-5 text-primary sm:size-6" />
            {t(locale, "usersTitle")}
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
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

      <Card size="sm" className="md:min-h-0 md:flex-1">
        <CardHeader className="shrink-0 pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm sm:text-base">
                {t(locale, "usersDirectory")}
              </CardTitle>
              <CardDescription className="text-xs">
                {t(locale, "usersDirectoryDesc")}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-52 sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setPage(1)
                  }}
                  placeholder={t(locale, "usersSearchPlaceholder")}
                  className="h-8 pl-9 text-xs"
                />
              </div>
              <Select
                value={roleFilter}
                onValueChange={(v) => {
                  setRoleFilter(v ?? "ALL")
                  setPage(1)
                }}
              >
                <SelectTrigger className="h-8 w-36 text-xs">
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
              <AdminPaginationBar
                compact
                locale={locale}
                summary=""
                page={currentPage}
                hasPrev={currentPage > 1}
                hasNext={currentPage < totalPages}
                pageSize={pageSize}
                pageSizeOptions={[25, 50, 100, 200, 500, 1000]}
                onPageSizeChange={(n) => {
                  setPageSize(n)
                  setPage(1)
                }}
                onPrev={() => setPage((p) => Math.max(1, p - 1))}
                onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col space-y-2.5 md:min-h-0 md:flex-1">
          {isLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t(locale, "usersLoading")}
            </p>
          ) : filteredUsers.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t(locale, "usersNoMatch")}
            </p>
          ) : (
            <div className="max-h-[65dvh] min-h-[240px] divide-y overflow-y-auto overscroll-contain rounded-xl border px-3 md:max-h-none md:min-h-0 md:flex-1">
              {pagedUsers.map((u) => {
                const isSelf = me?.id === u.id
                const isGuest = u.email.endsWith("@guest.dengler.local")
                return (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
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

          {!isLoading && filteredUsers.length > 0 && (
            <AdminPaginationBar
              locale={locale}
              summary={t(locale, "checkpointsAdminPagination", {
                page: currentPage,
                shown: pagedUsers.length,
                total: filteredUsers.length.toLocaleString(),
              })}
              page={currentPage}
              hasPrev={currentPage > 1}
              hasNext={currentPage < totalPages}
              onPrev={() => setPage((p) => Math.max(1, p - 1))}
              onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
            />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
