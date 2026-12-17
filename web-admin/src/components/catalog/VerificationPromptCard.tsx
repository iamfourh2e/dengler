import { CheckCircle2, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { SafetyLevel } from "@/api/types"
import { SafetyBadge } from "./SafetyBadge"

export interface VerificationPromptCardProps {
  entityType: "CHECKPOINT" | "SAFETY_ZONE" | "SUBMISSION"
  entityId: string
  title: string
  currentLevel: SafetyLevel
  lastVerifiedAt?: string
  proposedSummary?: string
  onAction?: (
    action: "verify_entity" | "dismiss",
    payload: { entityType: string; entityId: string }
  ) => void
}

/** A2UI Catalog Component: VerificationPromptCard (Human-in-the-Loop) */
export function VerificationPromptCard({
  entityType,
  entityId,
  title,
  currentLevel,
  lastVerifiedAt,
  proposedSummary,
  onAction,
}: VerificationPromptCardProps) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm">{title}</CardTitle>
          <SafetyBadge level={currentLevel} />
        </div>
        <p className="text-xs text-muted-foreground">
          {entityType} · Last verified{" "}
          {lastVerifiedAt
            ? new Date(lastVerifiedAt).toLocaleDateString()
            : "Never"}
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
          Confirm & Verify
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => onAction?.("dismiss", { entityType, entityId })}
        >
          <XCircle className="mr-1.5 size-3.5" />
          Dismiss
        </Button>
      </CardFooter>
    </Card>
  )
}
