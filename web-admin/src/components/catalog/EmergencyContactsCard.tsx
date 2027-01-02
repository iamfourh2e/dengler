import { useState } from "react"
import { Building2, ChevronDown, PhoneCall, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { enumLabel, provinceLabel as getProvinceLabel } from "@/lib/labels"
import { t, type TranslationKey } from "@/lib/i18n"
import {
  localize,
  type EmergencyContact,
  type Locale,
  type Province,
} from "@/api/types"

export interface EmergencyContactsCardProps {
  contacts: EmergencyContact[]
  province?: Province
  locale?: Locale
  onAction?: (action: "dial_phone", payload: { phone: string }) => void
}

interface NationalHotline {
  phone: string
  labelKey: TranslationKey
  subKey: TranslationKey
}

const EMERGENCY_HOTLINES: NationalHotline[] = [
  {
    phone: "117",
    labelKey: "hotlineNationalPolice",
    subKey: "hotlineNationalPoliceSub",
  },
  {
    phone: "118",
    labelKey: "hotlineFireRescue",
    subKey: "hotlineFireRescueSub",
  },
  {
    phone: "119",
    labelKey: "hotlineAmbulance",
    subKey: "hotlineAmbulanceSub",
  },
  {
    phone: "1291",
    labelKey: "hotlineGendarmerie",
    subKey: "hotlineGendarmerieSub",
  },
]

const ADMIN_HOTLINES: NationalHotline[] = [
  {
    phone: "012942484",
    labelKey: "hotlineTouristPolice",
    subKey: "hotlineTouristPoliceSub",
  },
  {
    phone: "115",
    labelKey: "hotlineHealth",
    subKey: "hotlineHealthSub",
  },
  {
    phone: "1280",
    labelKey: "hotlinePublicWorks",
    subKey: "hotlinePublicWorksSub",
  },
  {
    phone: "1299",
    labelKey: "hotlineEnvironment",
    subKey: "hotlineEnvironmentSub",
  },
  {
    phone: "1288",
    labelKey: "hotlineElectricity",
    subKey: "hotlineElectricitySub",
  },
  {
    phone: "1275",
    labelKey: "hotlineWater",
    subKey: "hotlineWaterSub",
  },
]

/** A2UI Catalog Component: EmergencyContactsCard */
export function EmergencyContactsCard({
  contacts,
  province,
  locale = "en",
  onAction,
}: EmergencyContactsCardProps) {
  const [showEmergencyCard, setShowEmergencyCard] = useState(false)
  const [showAdminList, setShowAdminList] = useState(false)
  const provinceLabel = province
    ? getProvinceLabel(province, locale)
    : undefined

  const dial = (phone: string) => {
    if (onAction) {
      onAction("dial_phone", { phone })
    } else {
      window.open(`tel:${phone}`, "_self")
    }
  }

  return (
    <div className="space-y-2.5">
      {/* Custom Checkpoint / Place & Creator Contacts (when provided) */}
      {contacts && contacts.length > 0 && (
        <Card className="border-emerald-500/25 bg-emerald-500/5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-xs font-semibold tracking-wide text-emerald-700 dark:text-emerald-300">
              <UserRound className="size-3.5" />
              {t(locale, "emergencyContactsPlaceTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {contacts.map((c, idx) => (
              <div
                key={`${c.phone}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-2xl bg-background/85 px-3 py-2 ring-1 ring-border"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {localize(c.label, locale)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {c.phone} · {enumLabel(c.type, locale)}
                  </p>
                </div>
                <Button
                  size="sm"
                  className="rounded-full bg-emerald-600 text-white hover:bg-emerald-500"
                  onClick={() => dial(c.phone)}
                >
                  <PhoneCall className="mr-1.5 size-3.5" />
                  {t(locale, "call")}
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Cambodia 24/7 Emergency & Public Administration Hotlines (collapsed by default) */}
      <Card className="gap-2 border-border/70 bg-muted/20 py-2">
        <CardHeader className="px-3 py-0">
          <button
            type="button"
            aria-expanded={showEmergencyCard}
            onClick={() => setShowEmergencyCard((v) => !v)}
            className="flex w-full cursor-pointer items-center justify-between gap-2 py-0.5 text-left"
          >
            <CardTitle className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold tracking-wide text-foreground">
              <PhoneCall className="size-3 shrink-0 text-red-500" />
              <span className="truncate">
                {t(locale, "emergencyContactsTitle")}
              </span>
            </CardTitle>
            <div className="flex shrink-0 items-center gap-1.5">
              {provinceLabel && (
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9.5px] font-medium text-muted-foreground">
                  {provinceLabel}
                </span>
              )}
              <ChevronDown
                className={`size-3.5 text-muted-foreground transition-transform ${
                  showEmergencyCard ? "rotate-180" : ""
                }`}
              />
            </div>
          </button>
        </CardHeader>
        {showEmergencyCard && (
          <CardContent className="space-y-2 px-3 pt-1 pb-0.5">
            {/* 24/7 Emergency Quick-Dial 2x2 Grid */}
            <div className="grid grid-cols-2 gap-1">
              {EMERGENCY_HOTLINES.map((item) => (
                <button
                  key={item.phone}
                  type="button"
                  onClick={() => dial(item.phone)}
                  className="flex cursor-pointer items-center justify-between gap-1.5 rounded-lg border border-red-500/20 bg-red-500/8 px-2 py-1.5 text-left transition hover:bg-red-500/15"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[11px] leading-tight font-semibold text-foreground">
                      {t(locale, item.labelKey)}
                    </p>
                    <p className="truncate text-[9.5px] leading-tight text-muted-foreground">
                      {t(locale, item.subKey)}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                    <PhoneCall className="size-2.5" />
                    {item.phone}
                  </span>
                </button>
              ))}
            </div>

            {/* Public Administration & Essential Services (hidden by default) */}
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setShowAdminList((v) => !v)}
                className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-border/60 bg-background/70 px-2 py-1 text-[10.5px] font-medium text-muted-foreground transition hover:text-foreground"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <Building2 className="size-3 shrink-0 text-blue-500" />
                  <span className="truncate">
                    {t(locale, "emergencyServicesToggle")}
                  </span>
                </span>
                <ChevronDown
                  className={`size-3 shrink-0 transition-transform ${showAdminList ? "rotate-180" : ""}`}
                />
              </button>

              {showAdminList && (
                <div className="space-y-1 pt-0.5">
                  {ADMIN_HOTLINES.map((item) => (
                    <div
                      key={item.phone}
                      className="flex items-center justify-between gap-2 rounded-lg bg-background/80 px-2 py-1 ring-1 ring-border/70"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-medium text-foreground">
                          {t(locale, item.labelKey)}
                        </p>
                        <p className="truncate text-[9.5px] text-muted-foreground">
                          {t(locale, item.subKey)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-6 shrink-0 rounded-full px-2 text-[10.5px] font-semibold"
                        onClick={() => dial(item.phone)}
                      >
                        <PhoneCall className="mr-1 size-2.5 text-emerald-500" />
                        {item.phone.length <= 4
                          ? item.phone
                          : t(locale, "call")}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        )}
      </Card>
    </div>
  )
}
