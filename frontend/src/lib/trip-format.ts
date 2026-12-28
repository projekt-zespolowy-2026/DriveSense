import type { TripSource } from "@/api/generated/model"

export const TELEMETRY_MAX_POINTS = 300
export const TRIPS_PAGE_SIZE = 20
export const DRIVER_RECENT_TRIPS_LIMIT = 5
export const MECHANIC_RECENT_TRIPS_LIMIT = 5

export type TripRole = "driver" | "mechanic"

export const TRIP_SOURCE_LABELS: Record<TripSource, string> = {
  device: "Urządzenie",
  import_json: "Import JSON",
  import_csv: "Import CSV",
}

const dateTimeFormatter = new Intl.DateTimeFormat("pl-PL", {
  dateStyle: "medium",
  timeStyle: "short",
})

export function formatDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return "—"
  }
  return dateTimeFormatter.format(date)
}

export function formatDuration(startTime: string, endTime: string): string {
  const start = new Date(startTime).getTime()
  const end = new Date(endTime).getTime()
  if (Number.isNaN(start) || Number.isNaN(end)) {
    return "—"
  }

  const totalSeconds = Math.max(0, Math.floor((end - start) / 1000))
  if (totalSeconds < 60) {
    return `${totalSeconds} s`
  }

  const totalMinutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (totalMinutes < 60) {
    return seconds > 0
      ? `${totalMinutes} min ${seconds} s`
      : `${totalMinutes} min`
  }

  const totalHours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (totalHours < 24) {
    return minutes > 0
      ? `${totalHours} godz. ${minutes} min`
      : `${totalHours} godz.`
  }

  const days = Math.floor(totalHours / 24)
  const hours = totalHours % 24
  const dayLabel = days === 1 ? "dzień" : "dni"
  return hours > 0
    ? `${days} ${dayLabel} ${hours} godz.`
    : `${days} ${dayLabel}`
}

export function getRoleTripsPath(role: TripRole): string {
  return `/${role}/trips`
}

export function getTripDetailsPath(role: TripRole, tripId: number): string {
  return `/${role}/trips/${tripId}`
}

export function getDtcDetailsPath(role: TripRole, code: string): string {
  return `/${role}/dtc/${encodeURIComponent(code)}`
}

export function getVehicleTripsPath(role: TripRole, vehicleId: number): string {
  return `${getRoleTripsPath(role)}?vehicle_id=${vehicleId}`
}

export function getMechanicImportPath(): string {
  return "/mechanic/import"
}
