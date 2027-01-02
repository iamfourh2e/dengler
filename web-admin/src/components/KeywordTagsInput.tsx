import { useState } from "react"
import { Plus, Tag, X } from "lucide-react"
import type { Locale } from "@/api/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { t } from "@/lib/i18n"
import { formatKeywordsMetadata, parseKeywordList } from "@/lib/place-search"

interface KeywordTagsInputProps {
  value: string
  onChange: (next: string) => void
  locale?: Locale
  disabled?: boolean
}

/** Interactive hashtag/keyword pill editor stored cleanly as comma-separated searchable tags. */
export function KeywordTagsInput({
  value,
  onChange,
  locale = "en",
  disabled = false,
}: KeywordTagsInputProps) {
  const [draft, setDraft] = useState("")
  const tags = parseKeywordList(value)

  const commitDraft = (raw: string) => {
    const nextTokens = parseKeywordList(raw)
    if (nextTokens.length === 0) {
      setDraft("")
      return
    }
    const merged = formatKeywordsMetadata([...tags, ...nextTokens].join(", "))
    onChange(merged)
    setDraft("")
  }

  const removeTag = (target: string) => {
    const remaining = tags.filter(
      (tag) => tag.toLowerCase() !== target.toLowerCase()
    )
    onChange(remaining.join(", "))
  }

  return (
    <div className="space-y-1.5 rounded-2xl border border-border/70 bg-muted/25 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <Label className="inline-flex items-center gap-1.5 text-xs font-medium">
          <Tag className="size-3.5 text-blue-500" />
          <span>{t(locale, "keywordsLabel")}</span>
        </Label>
        {tags.length > 0 && (
          <span className="rounded-full bg-blue-500/12 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">
            {tags.length}
          </span>
        )}
      </div>

      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300"
            >
              <span>#{tag}</span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => removeTag(tag)}
                  aria-label={`${t(locale, "delete")} ${tag}`}
                  className="cursor-pointer rounded-full p-0.5 transition hover:bg-blue-500/20"
                >
                  <X className="size-2.5" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1.5">
        <Input
          disabled={disabled}
          value={draft}
          onChange={(e) => {
            const val = e.target.value
            if (/[,،、;]$/.test(val)) {
              commitDraft(val.slice(0, -1))
              return
            }
            setDraft(val)
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              commitDraft(draft)
            } else if (e.key === "Backspace" && !draft && tags.length > 0) {
              removeTag(tags[tags.length - 1])
            }
          }}
          onBlur={() => {
            if (draft.trim()) {
              commitDraft(draft)
            }
          }}
          placeholder={t(locale, "keywordsPlaceholder")}
          className="h-8 flex-1 bg-background text-base sm:text-xs"
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || !draft.trim()}
          onClick={() => commitDraft(draft)}
          className="h-8 shrink-0 gap-1 rounded-full px-3 text-xs"
        >
          <Plus className="size-3.5" />
          <span>{t(locale, "keywordsAdd")}</span>
        </Button>
      </div>

      <p className="text-[10.5px] leading-snug text-muted-foreground">
        {t(locale, "keywordsHint")}
      </p>
    </div>
  )
}
