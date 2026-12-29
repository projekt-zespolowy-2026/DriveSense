import type {
  Trip,
  User,
  Vehicle,
  VehicleStatus,
} from "@/api/generated/model"

export const VEHICLES_LIMIT = 200
export const VEHICLES_PAGE_SIZE = 20

export const VEHICLE_STATUS_LABELS: Record<VehicleStatus, string> = {
  active: "Aktywny",
  inactive: "Nieaktywny",
}

export function formatVehicleOwner(
  ownerId: number | null,
  users?: readonly User[],
): string {
  if (ownerId === null) {
    return "Nieprzypisany"
  }

  const owner = users?.find((user) => user.id === ownerId)
  return owner ? owner.email : `Użytkownik #${ownerId}`
}

export function formatVehicleLabel(vehicle: Vehicle): string {
  const name = [vehicle.make, vehicle.model]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ")
  const vin = vehicle.vin.trim()

  if (name && vin) {
    return `${name} (${vin})`
  }
  if (name) {
    return `${name} (#${vehicle.id})`
  }
  if (vin) {
    return vin
  }
  return `Pojazd #${vehicle.id}`
}

export function formatTripVehicleLabel(
  trip: Pick<Trip, "vehicle_id" | "vin">,
  vehicles?: readonly Vehicle[],
): string {
  const vehicle =
    trip.vehicle_id !== null
      ? vehicles?.find((item) => item.id === trip.vehicle_id)
      : undefined

  if (vehicle) {
    return formatVehicleLabel(vehicle)
  }

  const vin = trip.vin?.trim()
  if (vin) {
    return vin
  }

  if (trip.vehicle_id !== null) {
    return `Pojazd #${trip.vehicle_id}`
  }

  return "—"
}
