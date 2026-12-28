import type { ReactNode } from "react"
import { Link, useParams } from "react-router"

import { getRoleHomePath } from "@/auth/role-home"
import { useGetTrip } from "@/api/generated"
import type { Trip } from "@/api/generated/model"
import { isProblemError } from "@/api/problem"
import { HealthScoreCard } from "@/components/HealthScoreCard"
import { TelemetryCharts } from "@/components/TelemetryCharts"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  formatDateTime,
  formatDuration,
  getDtcDetailsPath,
  getRoleTripsPath,
  TRIP_SOURCE_LABELS,
  type TripRole,
} from "@/lib/trip-format"
import { cn } from "@/lib/utils"

const POSITIVE_INTEGER_PATTERN = /^[1-9]\d*$/
const MISSING_VALUE = "—"

type TripDetailsRole = TripRole | "admin"

function parsePositiveInteger(
  value: string | null | undefined,
): number | undefined {
  if (!value || !POSITIVE_INTEGER_PATTERN.test(value)) {
    return undefined
  }

  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) {
    return undefined
  }

  return parsed
}

function BackToTripsLink({ role }: { role: TripDetailsRole }) {
  return (
    <Link
      to={
        role === "admin" ? getRoleHomePath("admin") : getRoleTripsPath(role)
      }
      className={cn(
        buttonVariants({ variant: "outline", size: "sm" }),
        "w-fit",
      )}
    >
      {role === "admin"
        ? "Wróć do panelu administratora"
        : "Wróć do listy tras"}
    </Link>
  )
}

function TripPageHeader({ role }: { role: TripDetailsRole }) {
  return (
    <header className="flex flex-col gap-3">
      <BackToTripsLink role={role} />
      <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
        Szczegóły trasy
      </h1>
    </header>
  )
}

function TripNotFoundView({ role }: { role: TripDetailsRole }) {
  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
          Nie znaleziono trasy
        </h1>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          Trasa o podanym identyfikatorze nie istnieje lub nie masz do niej
          dostępu.
        </p>
      </header>
      <div>
        <BackToTripsLink role={role} />
      </div>
    </section>
  )
}

function TripDetailsSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-4"
    >
      <span className="sr-only">Wczytywanie szczegółów trasy…</span>
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          {Array.from({ length: 9 }, (_, index) => (
            <div
              key={index}
              aria-hidden="true"
              className="flex flex-col gap-2"
            >
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-5 w-40 max-w-full" />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function MetadataItem({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  )
}

function TripMetadataCard({ trip }: { trip: Trip }) {
  const vin = trip.vin?.trim()
  const vehicleLabel =
    trip.vehicle_id !== null
      ? `Pojazd #${trip.vehicle_id}`
      : MISSING_VALUE

  return (
    <Card>
      <CardHeader>
        <CardTitle>Metadane trasy</CardTitle>
        <CardDescription>Podstawowe informacje o trasie.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          <MetadataItem label="ID trasy">#{trip.id}</MetadataItem>
          <MetadataItem label="Źródło">
            {TRIP_SOURCE_LABELS[trip.source] ?? trip.source}
          </MetadataItem>
          <MetadataItem label="Rozpoczęcie">
            {formatDateTime(trip.start_time)}
          </MetadataItem>
          <MetadataItem label="Zakończenie">
            {formatDateTime(trip.end_time)}
          </MetadataItem>
          <MetadataItem label="Czas trwania">
            {formatDuration(trip.start_time, trip.end_time)}
          </MetadataItem>
          <MetadataItem label="VIN">{vin || MISSING_VALUE}</MetadataItem>
          <MetadataItem label="Pojazd">{vehicleLabel}</MetadataItem>
          <MetadataItem label="Urządzenie">
            {trip.device_id || MISSING_VALUE}
          </MetadataItem>
          <MetadataItem label="Utworzono">
            {formatDateTime(trip.created_at)}
          </MetadataItem>
        </dl>
      </CardContent>
    </Card>
  )
}

function TripDtcCodesCard({ role, trip }: { role: TripDetailsRole; trip: Trip }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Kody DTC</CardTitle>
        <CardDescription>
          Aktywne kody diagnostyczne zarejestrowane podczas trasy.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {trip.dtc_codes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Brak kodów DTC</p>
        ) : (
          <ul
            className="flex flex-wrap gap-2"
            aria-label={`Kody DTC trasy #${trip.id}`}
          >
            {trip.dtc_codes.map((code) => (
              <li key={code}>
                {role === "admin" ? (
                  <Badge variant="destructive">{code}</Badge>
                ) : (
                  <Badge
                    variant="destructive"
                    render={<Link to={getDtcDetailsPath(role, code)} />}
                  >
                    {code}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function TripDetailsContent({
  role,
  tripId,
}: {
  role: TripDetailsRole
  tripId: number
}) {
  const tripQuery = useGetTrip(tripId)

  if (tripQuery.isPending) {
    return (
      <section className="flex flex-col gap-6">
        <TripPageHeader role={role} />
        <TripDetailsSkeleton />
      </section>
    )
  }

  if (tripQuery.isError) {
    if (isProblemError(tripQuery.error) && tripQuery.error.status === 404) {
      return <TripNotFoundView role={role} />
    }

    return (
      <section className="flex flex-col gap-6">
        <TripPageHeader role={role} />
        <div className="flex flex-col gap-4">
          <Alert variant="destructive">
            <AlertTitle>Nie udało się wczytać trasy</AlertTitle>
            <AlertDescription>
              Wystąpił problem z pobraniem szczegółów trasy. Spróbuj ponownie.
            </AlertDescription>
          </Alert>
          <Button
            type="button"
            className="w-fit"
            disabled={tripQuery.isFetching}
            aria-busy={tripQuery.isFetching || undefined}
            onClick={() => {
              void tripQuery.refetch()
            }}
          >
            Spróbuj ponownie
          </Button>
        </div>
      </section>
    )
  }

  const trip = tripQuery.data

  if (!trip) {
    return (
      <section className="flex flex-col gap-6">
        <TripPageHeader role={role} />
        <TripDetailsSkeleton />
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-6">
      <TripPageHeader role={role} />
      <TripMetadataCard trip={trip} />
      <TripDtcCodesCard role={role} trip={trip} />
      <HealthScoreCard tripId={tripId} />
      <TelemetryCharts tripId={tripId} />
    </section>
  )
}

export interface TripDetailsPageProps {
  role: TripDetailsRole
}

export function TripDetailsPage({ role }: TripDetailsPageProps) {
  const { tripId: rawTripId } = useParams()
  const tripId = parsePositiveInteger(rawTripId)

  if (tripId === undefined) {
    return <TripNotFoundView role={role} />
  }

  return <TripDetailsContent role={role} tripId={tripId} />
}
