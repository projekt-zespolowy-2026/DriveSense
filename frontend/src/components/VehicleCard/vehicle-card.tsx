import { Link } from "react-router"

import type { Vehicle } from "@/api/generated/model"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  formatVehicleLabel,
  VEHICLE_STATUS_LABELS,
} from "@/lib/vehicle-format"
import {
  getVehicleTripsPath,
  type TripRole,
} from "@/lib/trip-format"
import { cn } from "@/lib/utils"

export interface VehicleCardProps {
  vehicle: Vehicle
  role: TripRole
}

export function VehicleCard({ vehicle, role }: VehicleCardProps) {
  const name =
    [vehicle.make, vehicle.model]
      .map((part) => part.trim())
      .filter(Boolean)
      .join(" ") || `Pojazd #${vehicle.id}`
  const statusLabel = VEHICLE_STATUS_LABELS[vehicle.status] ?? vehicle.status

  return (
    <Card className="h-full">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardTitle className="break-words">{name}</CardTitle>
          <Badge
            variant={vehicle.status === "active" ? "secondary" : "outline"}
          >
            {statusLabel}
          </Badge>
        </div>
        <CardDescription>Rok {vehicle.year}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <p className="font-mono text-xs break-all text-muted-foreground">
          {vehicle.vin || "—"}
        </p>
        <div className="mt-auto">
          <Link
            to={getVehicleTripsPath(role, vehicle.id)}
            aria-label={`Trasy pojazdu: ${formatVehicleLabel(vehicle)}`}
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "w-fit",
            )}
          >
            Trasy pojazdu
          </Link>
        </div>
      </CardContent>
    </Card>
  )
}
