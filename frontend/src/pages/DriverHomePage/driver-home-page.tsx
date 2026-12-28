import { Link } from "react-router"

import { useListTrips, useListVehicles } from "@/api/generated"
import type { Trip, Vehicle } from "@/api/generated/model"
import { DtcWarningsSection } from "@/components/DtcWarningsSection"
import { HealthScoreCard } from "@/components/HealthScoreCard"
import { RetryableAlert } from "@/components/RetryableAlert"
import { VehicleCard } from "@/components/VehicleCard"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  DRIVER_RECENT_TRIPS_LIMIT,
  formatDateTime,
  formatDuration,
  getRoleTripsPath,
  getTripDetailsPath,
} from "@/lib/trip-format"
import { formatTripVehicleLabel, VEHICLES_LIMIT } from "@/lib/vehicle-format"
import { cn } from "@/lib/utils"

function VehiclesSkeleton() {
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

interface VehiclesSectionProps {
  vehicles: Vehicle[]
  isPending: boolean
  isError: boolean
  isFetching: boolean
  onRetry: () => void
}

function VehiclesSection({
  vehicles,
  isPending,
  isError,
  isFetching,
  onRetry,
}: VehiclesSectionProps) {
  return (
    <section
      aria-labelledby="driver-vehicles-heading"
      className="flex flex-col gap-4"
    >
      <h2
        id="driver-vehicles-heading"
        className="font-heading text-xl font-semibold tracking-wider uppercase"
      >
        Pojazdy
      </h2>
      {isPending ? (
        <VehiclesSkeleton />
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
              Nie masz przypisanych żadnych pojazdów.
            </p>
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {vehicles.map((vehicle) => (
            <li key={vehicle.id} className="min-w-0">
              <VehicleCard vehicle={vehicle} role="driver" />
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
          {Array.from({ length: DRIVER_RECENT_TRIPS_LIMIT }, (_, index) => (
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
                <Badge variant="destructive">{code}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Link
        to={getTripDetailsPath("driver", trip.id)}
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
      aria-labelledby="driver-recent-trips-heading"
      className="flex min-w-0 flex-col gap-4"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <h2
          id="driver-recent-trips-heading"
          className="font-heading text-xl font-semibold tracking-wider uppercase"
        >
          Ostatnie trasy
        </h2>
        <Link
          to={getRoleTripsPath("driver")}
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
              Po zakończeniu pierwszej trasy pojawi się ona w tym miejscu.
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

function HealthScoreSkeleton() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Health Score</CardTitle>
        <CardDescription>Wynik analizy stanu technicznego trasy.</CardDescription>
      </CardHeader>
      <CardContent>
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col gap-4"
        >
          <span className="sr-only">Wczytywanie Health Score…</span>
          <Skeleton aria-hidden="true" className="h-20 w-full" />
          <Skeleton aria-hidden="true" className="h-4 w-44" />
        </div>
      </CardContent>
    </Card>
  )
}

function HealthScoreSection({
  trips,
  isPending,
}: {
  trips: Trip[]
  isPending: boolean
}) {
  if (isPending) {
    return <HealthScoreSkeleton />
  }

  const latestTrip = trips[0]
  if (!latestTrip) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Health Score</CardTitle>
          <CardDescription>Wynik analizy stanu technicznego trasy.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-1">
            <h2 className="font-heading text-base font-semibold tracking-wider uppercase">
              Analiza niedostępna
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Brak tras, dla których można wyświetlić raport zdrowia.
            </p>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p className="text-xs break-words text-muted-foreground">
        Ostatni znany wynik dla trasy{" "}
        <Link
          to={getTripDetailsPath("driver", latestTrip.id)}
          className="font-medium text-foreground underline underline-offset-4 outline-none hover:text-foreground/70 focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          #{latestTrip.id}
        </Link>{" "}
        · {formatDateTime(latestTrip.start_time)}
      </p>
      <HealthScoreCard tripId={latestTrip.id} />
    </div>
  )
}

export function DriverHomePage() {
  const vehiclesQuery = useListVehicles({ limit: VEHICLES_LIMIT })
  const tripsQuery = useListTrips({ limit: DRIVER_RECENT_TRIPS_LIMIT })

  const vehicles = vehiclesQuery.data?.items ?? []
  const trips = tripsQuery.data?.items ?? []

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
          Kierowca
        </h1>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          Podsumowanie Twoich pojazdów, ostatnich tras, Health Score i
          ostrzeżeń DTC.
        </p>
      </header>

      <VehiclesSection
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
          <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <RecentTripsSection
              trips={trips}
              vehicles={vehicles}
              isPending={tripsQuery.isPending}
            />
            <HealthScoreSection
              trips={trips}
              isPending={tripsQuery.isPending}
            />
          </div>
          <DtcWarningsSection
            role="driver"
            trips={trips}
            vehicles={vehicles}
            isPending={tripsQuery.isPending}
          />
        </>
      )}
    </section>
  )
}
