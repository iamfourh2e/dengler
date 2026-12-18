import { Signal, SignalLow, WifiOff } from "lucide-react"
import { t } from "@/lib/i18n"
import type { Locale, SignalCoverage, SignalStrength } from "@/api/types"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"

interface SignalCoveragePickerProps {
  value: SignalCoverage
  onChange: (next: SignalCoverage) => void
  locale?: Locale
  disabled?: boolean
}

const CARRIERS: { key: keyof SignalCoverage; label: string }[] = [
  { key: "smart", label: "Smart" },
  { key: "cellcard", label: "Cellcard" },
  { key: "metfone", label: "Metfone" },
]

export function SignalCoveragePicker({
  value,
  onChange,
  locale = "en",
  disabled = false,
}: SignalCoveragePickerProps) {
  const strengths: {
    value: SignalStrength
    label: string
    icon: typeof Signal
    activeClass: string
  }[] = [
    {
      value: "SIGNAL_STRENGTH_GOOD",
      label: t(locale, "signalGood"),
      icon: Signal,
      activeClass:
        "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-600/90 hover:text-white",
    },
    {
      value: "SIGNAL_STRENGTH_WEAK",
      label: t(locale, "signalWeak"),
      icon: SignalLow,
      activeClass:
        "border-amber-500 bg-amber-500 text-white hover:bg-amber-500/90 hover:text-white",
    },
    {
      value: "SIGNAL_STRENGTH_NONE",
      label: t(locale, "signalNone"),
      icon: WifiOff,
      activeClass:
        "border-slate-600 bg-slate-600 text-white hover:bg-slate-600/90 hover:text-white",
    },
  ]

  return (
    <div className="space-y-2 rounded-2xl border bg-muted/20 p-3">
      <Label className="text-xs font-medium">{t(locale, "mobileSignal")}</Label>
      <div className="space-y-2">
        {CARRIERS.map((carrier) => {
          const current = value[carrier.key] ?? "SIGNAL_STRENGTH_NONE"
          return (
            <div
              key={carrier.key}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <span className="min-w-16 text-xs font-medium">
                {carrier.label}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {strengths.map((opt) => {
                  const Icon = opt.icon
                  const active = current === opt.value
                  return (
                    <Button
                      key={opt.value}
                      type="button"
                      size="sm"
                      disabled={disabled}
                      variant={active ? "default" : "outline"}
                      className={`h-7 gap-1 rounded-full px-2.5 text-[11px] ${
                        active ? opt.activeClass : ""
                      }`}
                      onClick={() =>
                        onChange({
                          ...value,
                          [carrier.key]: opt.value,
                        })
                      }
                    >
                      <Icon className="size-3" />
                      {opt.label}
                    </Button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
