import type { Vehicle } from "@/api/generated/model"
import { Label } from "@/components/ui/label"
import {
  formatVehicleLabel,
  VEHICLE_STATUS_LABELS,
} from "@/lib/vehicle-format"

export interface DeviceVehicleSelectProps {
  id: string
  value: string
  vehicles?: readonly Vehicle[]
  currentVehicleId?: number | null
  disabled?: boolean
  error?: string
  onChange: (value: string) => void
}

export function DeviceVehicleSelect({
  id,
  value,
  vehicles,
  currentVehicleId,
  disabled,
  error,
  onChange,
}: DeviceVehicleSelectProps) {
  const vehicleList = vehicles ?? []
  const showCurrentVehicleOption =
    currentVehicleId != null &&
    !vehicleList.some((vehicle) => vehicle.id === currentVehicleId)

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Pojazd</Label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className="h-10 w-full min-w-0 border border-transparent border-b-input bg-transparent px-0 py-1 text-base transition-[color,border-color] outline-none focus-visible:border-b-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Nieprzypisany</option>
        {showCurrentVehicleOption && (
          <option value={String(currentVehicleId)}>
            Pojazd #{currentVehicleId}
          </option>
        )}
        {vehicleList.map((vehicle) => (
          <option key={vehicle.id} value={String(vehicle.id)}>
            {formatVehicleLabel(vehicle)} –{" "}
            {VEHICLE_STATUS_LABELS[vehicle.status]}
          </option>
        ))}
      </select>
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
