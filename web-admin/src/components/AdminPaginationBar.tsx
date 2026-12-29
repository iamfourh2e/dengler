import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { Locale } from "@/api/types"
import { t } from "@/lib/i18n"

interface AdminPaginationBarProps {
  locale: Locale
  summary: string
  page: number
  hasPrev: boolean
  hasNext: boolean
  loading?: boolean
  onPrev: () => void
  onNext: () => void
  pageSize?: number
  pageSizeOptions?: number[]
  onPageSizeChange?: (size: number) => void
  compact?: boolean
}

/** Shared pagination footer/header bar for admin tables and directories. */
export function AdminPaginationBar({
  locale,
  summary,
  page,
  hasPrev,
  hasNext,
  loading = false,
  onPrev,
  onNext,
  pageSize,
  pageSizeOptions = [10, 25, 50, 100],
  onPageSizeChange,
  compact = false,
}: AdminPaginationBarProps) {
  return (
    <div
      className={
        compact
          ? "flex shrink-0 flex-wrap items-center gap-2 text-xs text-muted-foreground"
          : "flex shrink-0 flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground"
      }
    >
      {!compact && <span>{summary}</span>}

      <div className="flex flex-wrap items-center gap-2">
        {pageSize !== undefined && onPageSizeChange && (
          <div className="flex items-center gap-1.5">
            <span>{t(locale, "approvalsRows")}</span>
            <Select
              value={String(pageSize)}
              onValueChange={(v) => {
                const n = Number(v)
                if (n > 0) onPageSizeChange(n)
              }}
            >
              <SelectTrigger className="h-7 w-22 text-xs">
                <SelectValue>{pageSize}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {pageSizeOptions.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={compact ? "h-8 px-2.5 text-xs" : undefined}
            disabled={!hasPrev || loading}
            onClick={onPrev}
            aria-label={t(locale, "checkpointsAdminPrevious")}
          >
            <ChevronLeft className={compact ? "size-3.5" : "mr-1 size-3.5"} />
            {!compact && t(locale, "checkpointsAdminPrevious")}
          </Button>
          {compact && (
            <span className="min-w-9 text-center font-medium text-foreground">
              {page}
            </span>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={compact ? "h-8 px-2.5 text-xs" : undefined}
            disabled={!hasNext || loading}
            onClick={onNext}
            aria-label={t(locale, "checkpointsAdminNext")}
          >
            {!compact && t(locale, "checkpointsAdminNext")}
            <ChevronRight className={compact ? "size-3.5" : "ml-1 size-3.5"} />
          </Button>
        </div>
      </div>
    </div>
  )
}
