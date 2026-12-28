import { Link, useSearchParams } from "react-router"

import { useListTrips, useListVehicles } from "@/api/generated"
import type { Trip, Vehicle } from "@/api/generated/model"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  formatDateTime,
  formatDuration,
  getTripDetailsPath,
  TRIPS_PAGE_SIZE,
  TRIP_SOURCE_LABELS,
  type TripRole,
} from "@/lib/trip-format"

const POSITIVE_INTEGER_PATTERN = /^[1-9]\d*$/
const VEHICLES_LIMIT = 200

function parsePositiveInteger(value: string | null): number | undefined {
  if (!value || !POSITIVE_INTEGER_PATTERN.test(value)) {
    return undefined
  }

  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) {
    return undefined
  }

  return parsed
}

function formatVehicleLabel(vehicle: Vehicle): string {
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

function TripVehicle({ trip }: { trip: Trip }) {
  if (trip.vin) {
    return (
      <div className="flex flex-col gap-0.5">
        <span className="font-medium">{trip.vin}</span>
        {trip.vehicle_id !== null && (
          <span className="text-xs text-muted-foreground">
            Pojazd #{trip.vehicle_id}
          </span>
        )}
      </div>
    )
  }

  if (trip.vehicle_id !== null) {
    return <span>Pojazd #{trip.vehicle_id}</span>
  }

  return <span className="text-muted-foreground">—</span>
}

function TripDtcCodes({ trip }: { trip: Trip }) {
  if (trip.dtc_codes.length === 0) {
    return <span className="text-muted-foreground">Brak</span>
  }

  return (
    <ul
      className="flex flex-wrap gap-1.5"
      aria-label={`Kody DTC trasy #${trip.id}`}
    >
      {trip.dtc_codes.map((code) => (
        <li key={code}>
          <Badge variant="destructive">{code}</Badge>
        </li>
      ))}
    </ul>
  )
}

function TripsTableSkeleton() {
  return (
    <Card>
      <CardContent>
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col gap-4"
        >
          <span className="sr-only">Wczytywanie listy tras…</span>
          {Array.from({ length: 5 }, (_, index) => (
            <div
              key={index}
              aria-hidden="true"
              className="grid grid-cols-2 gap-4 sm:grid-cols-[1.2fr_0.8fr_1.4fr_0.8fr_1fr_auto]"
            >
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-5 w-16" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export interface TripsPageProps {
  role: TripRole
}

export function TripsPage({ role }: TripsPageProps) {
  const [searchParams, setSearchParams] = useSearchParams()
  const page = parsePositiveInteger(searchParams.get("page")) ?? 1
  const vehicleId = parsePositiveInteger(searchParams.get("vehicle_id"))
  const offset = (page - 1) * TRIPS_PAGE_SIZE

  const tripsQuery = useListTrips({
    limit: TRIPS_PAGE_SIZE,
    offset,
    ...(vehicleId !== undefined ? { vehicle_id: vehicleId } : {}),
  })
  const vehiclesQuery = useListVehicles({ limit: VEHICLES_LIMIT })

  const vehicles = vehiclesQuery.data?.items ?? []

  function updateParams(updates: {
    page?: number
    vehicleId?: number | null
  }) {
    const next = new URLSearchParams(searchParams)

    if (updates.page !== undefined) {
      if (updates.page <= 1) {
        next.delete("page")
      } else {
        next.set("page", String(updates.page))
      }
    }

    if (updates.vehicleId !== undefined) {
      if (updates.vehicleId === null) {
        next.delete("vehicle_id")
      } else {
        next.set("vehicle_id", String(updates.vehicleId))
      }
    }

    setSearchParams(next)
  }

  function handleVehicleChange(value: string) {
    const nextVehicleId = parsePositiveInteger(value)
    updateParams({ vehicleId: nextVehicleId ?? null, page: 1 })
  }

  function renderTripsBody() {
    if (tripsQuery.isPending) {
      return <TripsTableSkeleton />
    }

    if (tripsQuery.isError) {
      return (
        <div className="flex flex-col gap-4">
          <Alert variant="destructive">
            <AlertTitle>Nie udało się wczytać tras</AlertTitle>
            <AlertDescription>
              Wystąpił problem z pobraniem listy tras. Spróbuj ponownie.
            </AlertDescription>
          </Alert>
          <Button
            type="button"
            className="w-fit"
            disabled={tripsQuery.isFetching}
            aria-busy={tripsQuery.isFetching || undefined}
            onClick={() => {
              void tripsQuery.refetch()
            }}
          >
            Spróbuj ponownie
          </Button>
        </div>
      )
    }

    const data = tripsQuery.data
    const items = data?.items ?? []
    const total = data?.total ?? 0
    const limit = data && data.limit > 0 ? data.limit : TRIPS_PAGE_SIZE
    const responseOffset = Math.max(0, data?.offset ?? offset)
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const currentPage = Math.floor(responseOffset / limit) + 1
    const isOutOfRange =
      items.length === 0 && total > 0 && responseOffset >= total

    if (items.length === 0) {
      if (isOutOfRange) {
        const availablePages = totalPages === 1 ? "1" : `1–${totalPages}`
        return (
          <Card>
            <CardHeader>
              <CardTitle>Brak tras na tej stronie</CardTitle>
              <CardDescription>
                Strona {page} wykracza poza dostępny zakres (dostępne strony:{" "}
                {availablePages}).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => updateParams({ page: 1 })}
              >
                Przejdź do pierwszej strony
              </Button>
            </CardContent>
          </Card>
        )
      }

      if (vehicleId !== undefined) {
        return (
          <Card>
            <CardHeader>
              <CardTitle>Brak tras dla wybranego pojazdu</CardTitle>
              <CardDescription>
                Dla wybranego pojazdu nie znaleziono żadnych tras. Wyczyść
                filtr, aby zobaczyć wszystkie trasy.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => updateParams({ vehicleId: null, page: 1 })}
              >
                Wyczyść filtr
              </Button>
            </CardContent>
          </Card>
        )
      }

      return (
        <Card>
          <CardHeader>
            <CardTitle>Brak tras</CardTitle>
            <CardDescription>
              Nie znaleziono żadnych tras do wyświetlenia.
            </CardDescription>
          </CardHeader>
        </Card>
      )
    }

    const rangeStart = responseOffset + 1
    const rangeEnd = responseOffset + items.length
    const hasPrevious = responseOffset > 0
    const hasNext = responseOffset + limit < total

    return (
      <>
        <Card>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data rozpoczęcia</TableHead>
                  <TableHead>Czas trwania</TableHead>
                  <TableHead>Pojazd</TableHead>
                  <TableHead>Źródło</TableHead>
                  <TableHead>Kody DTC</TableHead>
                  <TableHead className="text-right">Szczegóły</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((trip) => (
                  <TableRow key={trip.id}>
                    <TableCell>{formatDateTime(trip.start_time)}</TableCell>
                    <TableCell>
                      {formatDuration(trip.start_time, trip.end_time)}
                    </TableCell>
                    <TableCell>
                      <TripVehicle trip={trip} />
                    </TableCell>
                    <TableCell>
                      {TRIP_SOURCE_LABELS[trip.source] ?? trip.source}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <TripDtcCodes trip={trip} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Link
                        to={getTripDetailsPath(role, trip.id)}
                        aria-label={`Szczegóły trasy #${trip.id}`}
                        className="text-xs font-semibold tracking-widest text-primary uppercase underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/30"
                      >
                        Szczegóły
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1 text-sm text-muted-foreground sm:flex-row sm:gap-4">
            <span>
              Wyświetlane {rangeStart}–{rangeEnd} z {total}
            </span>
            <span>
              Strona {currentPage} z {totalPages}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasPrevious}
              onClick={() => updateParams({ page: currentPage - 1 })}
            >
              Poprzednia
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasNext}
              onClick={() => updateParams({ page: currentPage + 1 })}
            >
              Następna
            </Button>
          </div>
        </div>
      </>
    )
  }

  const selectedVehicleMissing =
    vehicleId !== undefined &&
    !vehicles.some((vehicle) => vehicle.id === vehicleId)
  const vehiclesUnavailable =
    vehiclesQuery.isPending || vehiclesQuery.isError

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
          Trasy
        </h1>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          Przeglądaj trasy, filtruj według pojazdu i przechodź do szczegółów.
        </p>
      </header>

      <div className="flex w-full flex-col gap-1.5 sm:max-w-sm">
        <Label htmlFor="trips-vehicle-filter">Pojazd</Label>
        <select
          id="trips-vehicle-filter"
          value={vehicleId !== undefined ? String(vehicleId) : ""}
          disabled={vehiclesUnavailable}
          aria-describedby={
            vehiclesQuery.isError ? "trips-vehicle-filter-error" : undefined
          }
          onChange={(event) => handleVehicleChange(event.target.value)}
          className="h-10 w-full min-w-0 border border-transparent border-b-input bg-transparent px-0 py-1 text-base transition-[color,border-color] outline-none focus-visible:border-b-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
        >
          <option value="">Wszystkie pojazdy</option>
          {selectedVehicleMissing && vehicleId !== undefined && (
            <option value={String(vehicleId)}>Pojazd #{vehicleId}</option>
          )}
          {vehicles.map((vehicle) => (
            <option key={vehicle.id} value={String(vehicle.id)}>
              {formatVehicleLabel(vehicle)}
            </option>
          ))}
        </select>
        {vehiclesQuery.isError && (
          <p
            id="trips-vehicle-filter-error"
            className="text-xs text-destructive"
          >
            Nie udało się wczytać listy pojazdów.
          </p>
        )}
      </div>

      {renderTripsBody()}
    </section>
  )
}
