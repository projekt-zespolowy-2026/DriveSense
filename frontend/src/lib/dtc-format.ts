import type { DtcSeverity } from "@/api/generated/model"

export const DTC_CATALOG_PAGE_SIZE = 5

export const DTC_SEVERITY_LABELS: Record<DtcSeverity, string> = {
  critical: "Krytyczny",
  moderate: "Umiarkowany",
  info: "Informacyjny",
}

export const DTC_SEVERITY_ORDER: Record<DtcSeverity, number> = {
  critical: 0,
  moderate: 1,
  info: 2,
}

export const DTC_SEVERITIES = [
  "critical",
  "moderate",
  "info",
] as const satisfies readonly DtcSeverity[]

export function parseDtcSeverity(
  value: string | null,
): DtcSeverity | undefined {
  return DTC_SEVERITIES.find((severity) => severity === value)
}
