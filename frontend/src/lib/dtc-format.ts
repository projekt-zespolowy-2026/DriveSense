import type { DtcCode, DtcSeverity } from "@/api/generated/model"
import type { TripRole } from "@/lib/trip-format"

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

export interface DtcAdvice {
  title: string
  text: string
}

export function getDtcAdvice(
  entry: Pick<DtcCode, "driver_advice" | "mechanic_advice">,
  role: TripRole,
): DtcAdvice {
  const mechanicAdvice =
    role === "mechanic" ? entry.mechanic_advice?.trim() : undefined

  if (mechanicAdvice) {
    return { title: "Wskazówka dla mechanika", text: mechanicAdvice }
  }

  return { title: "Wskazówka dla kierowcy", text: entry.driver_advice }
}
