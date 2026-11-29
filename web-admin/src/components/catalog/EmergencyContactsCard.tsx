import { PhoneCall, Shield } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { t } from "@/lib/i18n"
import { formatEnumLabel, localize, type EmergencyContact, type Locale } from "@/api/types"

export interface EmergencyContactsCardProps {
  contacts: EmergencyContact[]
  locale?: Locale
  onAction?: (action: "dial_phone", payload: { phone: string }) => void
}

/** A2UI Catalog Component: EmergencyContactsCard */
export function EmergencyContactsCard({ contacts, locale = "en", onAction }: EmergencyContactsCardProps) {
  if (!contacts || contacts.length === 0) return null

  return (
    <Card className="border-red-500/20 bg-red-500/5">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold text-red-700 dark:text-red-300">
          <Shield className="size-4" />
          {t(locale, "emergencyContacts")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {contacts.map((c, idx) => (
          <div
            key={`${c.phone}-${idx}`}
            className="flex items-center justify-between gap-2 rounded-2xl bg-background/80 px-3 py-2 ring-1 ring-border"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{localize(c.label, locale)}</p>
              <p className="text-xs text-muted-foreground">
                {formatEnumLabel(c.type)} · {c.phone}
              </p>
            </div>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                if (onAction) {
                  onAction("dial_phone", { phone: c.phone })
                } else {
                  window.location.href = `tel:${c.phone}`
                }
              }}
            >
              <PhoneCall className="mr-1.5 size-3.5" />
              {t(locale, "call")}
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
