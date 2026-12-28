import { Link } from "react-router"

import { useListTrips, useListVehicles } from "@/api/generated"
import type { Trip, Vehicle } from "@/api/generated/model"
import { DtcWarningsSection } from "@/components/DtcWarningsSection"
import { RetryableAlert } from "@/components/RetryableAlert"
import { VehicleCard } from "@/components/VehicleCard"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  formatDateTime,
  formatDuration,
  getDtcDetailsPath,
  getMechanicImportPath,
  getRoleTripsPath,
  getTripDetailsPath,
  MECHANIC_RECENT_TRIPS_LIMIT,
} from "@/lib/trip-format"
import { formatTripVehicleLabel, VEHICLES_LIMIT } from "@/lib/vehicle-format"
import { cn } from "@/lib/utils"

function FleetSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      <span className="sr-only">Wczytywanie pojazdów…</span>
      {Array.from({ length: 3 }, (_, index) => (
        <Card key={index} aria-hidden="true">
          <CardContent className="flex flex-col gap-3">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-4 w-48 max-w-full" />
            <Skeleton className="h-8 w-32" />
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

interface FleetSectionProps {
  vehicles: Vehicle[]
  isPending: boolean
  isError: boolean
  isFetching: boolean
  onRetry: () => void
}

function FleetSection({
  vehicles,
  isPending,
  isError,
  isFetching,
  onRetry,
}: FleetSectionProps) {
  return (
    <section
      aria-labelledby="mechanic-vehicles-heading"
      className="flex flex-col gap-4"
    >
      <h2
        id="mechanic-vehicles-heading"
        className="font-heading text-xl font-semibold tracking-wider uppercase"
      >
        Pojazdy w serwisie
      </h2>
      {isPending ? (
        <FleetSkeleton />
      ) : isError ? (
        <RetryableAlert
          title="Nie udało się wczytać pojazdów"
          description="Wystąpił problem z pobraniem listy pojazdów. Spróbuj ponownie."
          isFetching={isFetching}
          onRetry={onRetry}
        />
      ) : vehicles.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-1">
            <p className="font-medium">Brak pojazdów</p>
            <p className="text-sm text-muted-foreground">
              W serwisie nie ma jeszcze żadnych pojazdów.
            </p>
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {vehicles.map((vehicle) => (
            <li key={vehicle.id} className="min-w-0">
              <VehicleCard vehicle={vehicle} role="mechanic" />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function RecentTripsSkeleton() {
  return (
    <Card>
      <CardContent>
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col gap-4"
        >
          <span className="sr-only">Wczytywanie ostatnich tras…</span>
          {Array.from({ length: MECHANIC_RECENT_TRIPS_LIMIT }, (_, index) => (
            <div
              key={index}
              aria-hidden="true"
              className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex flex-col gap-2">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-56 max-w-full" />
              </div>
              <Skeleton className="h-5 w-16" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

function RecentTripRow({
  trip,
  vehicles,
}: {
  trip: Trip
  vehicles: readonly Vehicle[]
}) {
  return (
    <li className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-sm font-medium">
          {formatDateTime(trip.start_time)}
        </span>
        <span className="text-xs break-words text-muted-foreground">
          {formatDuration(trip.start_time, trip.end_time)} ·{" "}
          {formatTripVehicleLabel(trip, vehicles)}
        </span>
        {trip.dtc_codes.length > 0 && (
          <ul
            className="flex flex-wrap gap-1.5"
            aria-label={`Kody DTC trasy #${trip.id}`}
          >
            {trip.dtc_codes.map((code) => (
              <li key={code}>
                <Badge
                  variant="destructive"
                  render={<Link to={getDtcDetailsPath("mechanic", code)} />}
                >
                  {code}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Link
        to={getTripDetailsPath("mechanic", trip.id)}
        aria-label={`Szczegóły trasy #${trip.id}`}
        className="shrink-0 text-xs font-semibold tracking-widest text-primary uppercase underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/30"
      >
        Szczegóły
      </Link>
    </li>
  )
}

interface RecentTripsSectionProps {
  trips: Trip[]
  vehicles: readonly Vehicle[]
  isPending: boolean
}

function RecentTripsSection({
  trips,
  vehicles,
  isPending,
}: RecentTripsSectionProps) {
  return (
    <section
      aria-labelledby="mechanic-recent-trips-heading"
      className="flex min-w-0 flex-col gap-4"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <h2
          id="mechanic-recent-trips-heading"
          className="font-heading text-xl font-semibold tracking-wider uppercase"
        >
          Ostatnie trasy
        </h2>
        <Link
          to={getRoleTripsPath("mechanic")}
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "w-fit",
          )}
        >
          Zobacz wszystkie trasy
        </Link>
      </div>
      {isPending ? (
        <RecentTripsSkeleton />
      ) : trips.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-1">
            <p className="font-medium">Brak tras</p>
            <p className="text-sm text-muted-foreground">
              Po zaimportowaniu pierwszej trasy lub przesłaniu jej z urządzenia
              pojawi się ona w tym miejscu.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent>
            <ul className="flex flex-col divide-y divide-border">
              {trips.map((trip) => (
                <RecentTripRow key={trip.id} trip={trip} vehicles={vehicles} />
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </section>
  )
}

export function MechanicHomePage() {
  const vehiclesQuery = useListVehicles({ limit: VEHICLES_LIMIT })
  const tripsQuery = useListTrips({ limit: MECHANIC_RECENT_TRIPS_LIMIT })

  const vehicles = vehiclesQuery.data?.items ?? []
  const trips = tripsQuery.data?.items ?? []

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
            Mechanik
          </h1>
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            Przeglądaj pojazdy i trasy w serwisie, sprawdzaj ostrzeżenia DTC i
            przechodź do katalogu kodów oraz importera plików.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/mechanic/dtc"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "w-fit",
            )}
          >
            Katalog DTC
          </Link>
          <Link
            to={getMechanicImportPath()}
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "w-fit",
            )}
          >
            Importuj trasę z pliku
          </Link>
        </div>
      </header>

      <FleetSection
        vehicles={vehicles}
        isPending={vehiclesQuery.isPending}
        isError={vehiclesQuery.isError}
        isFetching={vehiclesQuery.isFetching}
        onRetry={() => {
          void vehiclesQuery.refetch()
        }}
      />

      {tripsQuery.isError ? (
        <RetryableAlert
          title="Nie udało się wczytać tras"
          description="Wystąpił problem z pobraniem danych tras. Spróbuj ponownie."
          isFetching={tripsQuery.isFetching}
          onRetry={() => {
            void tripsQuery.refetch()
          }}
        />
      ) : (
        <>
          <RecentTripsSection
            trips={trips}
            vehicles={vehicles}
            isPending={tripsQuery.isPending}
          />
          <DtcWarningsSection
            role="mechanic"
            title="Ostatnie ostrzeżenia DTC"
            trips={trips}
            vehicles={vehicles}
            isPending={tripsQuery.isPending}
          />
        </>
      )}
    </section>
  )
}
