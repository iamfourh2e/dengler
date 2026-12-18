import { useState } from "react"
import { Building2, ChevronDown, PhoneCall, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { t } from "@/lib/i18n"
import {
  PROVINCES,
  formatEnumLabel,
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
  en: string
  km: string
  subEn: string
  subKm: string
}

const EMERGENCY_HOTLINES: NationalHotline[] = [
  {
    phone: "117",
    en: "National Police",
    km: "នគរបាលជាតិ",
    subEn: "24/7 Emergency",
    subKm: "បន្ទាន់ ២៤ ម៉ោង",
  },
  {
    phone: "118",
    en: "Fire & Rescue",
    km: "ពន្លត់អគ្គិភ័យ",
    subEn: "Fire Department",
    subKm: "សង្គ្រោះអគ្គិភ័យ",
  },
  {
    phone: "119",
    en: "Ambulance",
    km: "រថយន្តសង្គ្រោះ",
    subEn: "Medical Emergency",
    subKm: "សង្គ្រោះបន្ទាន់",
  },
  {
    phone: "1291",
    en: "Gendarmerie (GRK)",
    km: "កងរាជអាវុធហត្ថ",
    subEn: "Military Police",
    subKm: "អាវុធហត្ថ ២៤ ម៉ោង",
  },
]

const ADMIN_HOTLINES: NationalHotline[] = [
  {
    phone: "012942484",
    en: "Tourist Police",
    km: "នគរបាលទេសចរណ៍",
    subEn: "012 942 484 · Travel Support",
    subKm: "012 942 484 · ជំនួយភ្ញៀវទេសចរ",
  },
  {
    phone: "115",
    en: "Ministry of Health",
    km: "ក្រសួងសុខាភិបាល",
    subEn: "Health & Disease Hotline",
    subKm: "ប្រឹក្សាសុខភាពសាធារណៈ",
  },
  {
    phone: "1280",
    en: "Public Works & Transport",
    km: "ក្រសួងសាធារណការ និងដឹកជញ្ជូន",
    subEn: "Road & Traffic Issues (MPWT)",
    subKm: "រាយការណ៍ផ្លូវថ្នល់ និងចរាចរណ៍",
  },
  {
    phone: "1299",
    en: "Ministry of Environment",
    km: "ក្រសួងបរិស្ថាន",
    subEn: "Protected Areas & Rangers",
    subKm: "ឧទ្យានជាតិ និងឧទ្យានុរក្ស",
  },
  {
    phone: "1288",
    en: "Electricity (EDC)",
    km: "អគ្គិសនីកម្ពុជា (EDC)",
    subEn: "Power Outage & Utility",
    subKm: "ជួសជុល និងសេវាអគ្គិសនី",
  },
  {
    phone: "1275",
    en: "Water Supply Authority",
    km: "រដ្ឋាករទឹកស្វយ័ត",
    subEn: "Clean Water Utility",
    subKm: "សេវាផ្គត់ផ្គង់ទឹកស្អាត",
  },
]

/** A2UI Catalog Component: EmergencyContactsCard */
export function EmergencyContactsCard({
  contacts,
  province,
  locale = "en",
  onAction,
}: EmergencyContactsCardProps) {
  const [showAdminList, setShowAdminList] = useState(false)
  const isKm = locale === "km"

  const provinceObj = province
    ? PROVINCES.find((p) => p.value === province)
    : undefined
  const provinceLabel = provinceObj
    ? isKm
      ? provinceObj.km
      : provinceObj.label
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
              {isKm
                ? "លេខទំនាក់ទំនងម្ចាស់ទីតាំង / អ្នកបង្កើត"
                : "Place & Creator Contacts"}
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
                    {c.phone} · {formatEnumLabel(c.type)}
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

      {/* Cambodia 24/7 Emergency & Public Administration Hotlines */}
      <Card className="gap-2 border-border/70 bg-muted/20 py-2.5">
        <CardHeader className="px-3 py-0 pb-0.5">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-foreground">
              <PhoneCall className="size-3 shrink-0 text-red-500" />
              <span className="truncate">
                {isKm
                  ? "លេខបន្ទាន់ និងរដ្ឋបាលសាធារណៈ"
                  : "Emergency & Public Admin Contacts"}
              </span>
            </CardTitle>
            {provinceLabel && (
              <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[9.5px] font-medium text-muted-foreground">
                {provinceLabel}
              </span>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-2 px-3 py-0">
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
                    {isKm ? item.km : item.en}
                  </p>
                  <p className="truncate text-[9.5px] leading-tight text-muted-foreground">
                    {isKm ? item.subKm : item.subEn}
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
                  {isKm
                    ? "រដ្ឋបាល និងសេវាសាធារណៈ"
                    : "Public Administration & Services"}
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
                        {isKm ? item.km : item.en}
                      </p>
                      <p className="truncate text-[9.5px] text-muted-foreground">
                        {isKm ? item.subKm : item.subEn}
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
                      {item.phone.length <= 4 ? item.phone : t(locale, "call")}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
