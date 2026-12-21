import { CheckCircle2, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { Locale, SafetyLevel } from "@/api/types"
import { t, type TranslationKey } from "@/lib/i18n"
import { SafetyBadge } from "./SafetyBadge"

export interface VerificationPromptCardProps {
  entityType: "CHECKPOINT" | "SAFETY_ZONE" | "SUBMISSION"
  entityId: string
  title: string
  currentLevel: SafetyLevel
  lastVerifiedAt?: string
  proposedSummary?: string
  locale?: Locale
  onAction?: (
    action: "verify_entity" | "dismiss",
    payload: { entityType: string; entityId: string }
  ) => void
}

const ENTITY_KEYS: Record<
  VerificationPromptCardProps["entityType"],
  TranslationKey
> = {
  CHECKPOINT: "entityCheckpoint",
  SAFETY_ZONE: "entitySafetyZone",
  SUBMISSION: "entitySubmission",
}

/** A2UI Catalog Component: VerificationPromptCard (Human-in-the-Loop) */
export function VerificationPromptCard({
  entityType,
  entityId,
  title,
  currentLevel,
  lastVerifiedAt,
  proposedSummary,
  locale = "en",
  onAction,
}: VerificationPromptCardProps) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm">{title}</CardTitle>
          <SafetyBadge level={currentLevel} locale={locale} />
        </div>
        <p className="text-xs text-muted-foreground">
          {t(locale, ENTITY_KEYS[entityType])} ·{" "}
          {t(locale, "verifyLastVerified")}{" "}
          {lastVerifiedAt
            ? new Date(lastVerifiedAt).toLocaleDateString(
                locale === "km" ? "km-KH" : "en-US"
              )
            : t(locale, "never")}
        </p>
      </CardHeader>
      {proposedSummary && (
        <CardContent className="pb-3 text-xs text-muted-foreground">
          {proposedSummary}
        </CardContent>
      )}
      <CardFooter className="gap-2">
        <Button
          size="sm"
          onClick={() => onAction?.("verify_entity", { entityType, entityId })}
        >
          <CheckCircle2 className="mr-1.5 size-3.5" />
          {t(locale, "confirmAndVerify")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => onAction?.("dismiss", { entityType, entityId })}
        >
          <XCircle className="mr-1.5 size-3.5" />
          {t(locale, "dismiss")}
        </Button>
      </CardFooter>
    </Card>
  )
}
