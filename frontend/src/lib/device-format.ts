import type { DeviceStatus, Vehicle } from "@/api/generated/model"

import { formatDateTime } from "./trip-format"
import { formatVehicleLabel } from "./vehicle-format"

export const DEVICES_PAGE_SIZE = 20

export const DEVICE_STATUS_LABELS: Record<DeviceStatus, string> = {
  active: "Aktywne",
  revoked: "Odwołane",
}

export function formatDeviceVehicle(
  vehicleId: number | null,
  vehicles?: readonly Vehicle[],
): string {
  if (vehicleId === null) {
    return "Nieprzypisany"
  }

  const vehicle = vehicles?.find((item) => item.id === vehicleId)
  return vehicle ? formatVehicleLabel(vehicle) : `Pojazd #${vehicleId}`
}

export function formatDeviceLastSeen(lastSeenAt: string | null): string {
  return lastSeenAt ? formatDateTime(lastSeenAt) : "Brak połączenia"
}
