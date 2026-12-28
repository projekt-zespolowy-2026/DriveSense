import type { DtcSeverity } from "@/api/generated/model"
import { Badge } from "@/components/ui/badge"
import { DTC_SEVERITY_LABELS } from "@/lib/dtc-format"
import { cn } from "@/lib/utils"

const SEVERITY_CLASS_NAMES: Record<DtcSeverity, string> = {
  critical: "",
  moderate: "text-amber-700 dark:text-amber-400",
  info: "",
}

export interface DtcSeverityBadgeProps {
  severity: DtcSeverity
  className?: string
}

export function DtcSeverityBadge({
  severity,
  className,
}: DtcSeverityBadgeProps) {
  return (
    <Badge
      variant={severity === "critical" ? "destructive" : "secondary"}
      className={cn(SEVERITY_CLASS_NAMES[severity], className)}
    >
      {DTC_SEVERITY_LABELS[severity]}
    </Badge>
  )
}
