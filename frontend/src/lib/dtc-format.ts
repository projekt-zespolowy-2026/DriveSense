import type { DtcSeverity } from "@/api/generated/model"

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
