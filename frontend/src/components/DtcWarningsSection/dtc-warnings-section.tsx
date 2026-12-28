import { useQueries } from "@tanstack/react-query"
import { Link } from "react-router"

import { getGetDtcQueryOptions } from "@/api/generated"
import type { DtcCode, Trip, Vehicle } from "@/api/generated/model"
import { DtcSeverityBadge } from "@/components/DtcSeverityBadge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { DTC_SEVERITY_ORDER, getDtcAdvice } from "@/lib/dtc-format"
import {
  formatDateTime,
  getDtcDetailsPath,
  getTripDetailsPath,
  type TripRole,
} from "@/lib/trip-format"
import { formatTripVehicleLabel } from "@/lib/vehicle-format"

interface DtcWarningItemProps {
  code: string
  entry: DtcCode | undefined
  isPending: boolean
  isError: boolean
  isFetching: boolean
  role: TripRole
  onRetry: () => void
}

function DtcCodeLink({ code, role }: { code: string; role: TripRole }) {
  return (
    <Link
      to={getDtcDetailsPath(role, code)}
      className="font-mono text-sm font-semibold text-primary underline underline-offset-4 outline-none hover:text-primary/70 focus-visible:ring-2 focus-visible:ring-ring/30"
    >
      {code}
    </Link>
  )
}

function DtcWarningItem({
  code,
  entry,
  isPending,
  isError,
  isFetching,
  role,
  onRetry,
}: DtcWarningItemProps) {
  if (isPending) {
    return (
      <li
        aria-busy="true"
        className="flex flex-col gap-2 border-l-2 border-border pl-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <DtcCodeLink code={code} role={role} />
          <Skeleton aria-hidden="true" className="h-4 w-24" />
          <span className="sr-only">Wczytywanie opisu kodu {code}…</span>
        </div>
        <Skeleton aria-hidden="true" className="h-4 w-2/3 max-w-md" />
        <Skeleton aria-hidden="true" className="h-16 w-full" />
      </li>
    )
  }

  if (isError || !entry) {
    return (
      <li className="flex flex-col gap-2 border-l-2 border-destructive/50 pl-3">
        <DtcCodeLink code={code} role={role} />
        <div role="alert" className="flex flex-col gap-2">
          <p className="text-xs text-destructive">
            Nie udało się wczytać opisu kodu.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit"
            disabled={isFetching}
            aria-busy={isFetching || undefined}
            onClick={onRetry}
          >
            Spróbuj ponownie
          </Button>
        </div>
      </li>
    )
  }

  const advice = getDtcAdvice(entry, role)

  return (
    <li className="flex flex-col gap-2 border-l-2 border-border pl-3">
      <div className="flex flex-wrap items-center gap-2">
        <DtcCodeLink code={code} role={role} />
        <DtcSeverityBadge severity={entry.severity} />
      </div>
      <p className="text-sm font-medium break-words">{entry.description_pl}</p>
      <div className="flex flex-col gap-0.5">
        <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
          {advice.title}
        </p>
        <p className="text-sm leading-relaxed break-words text-muted-foreground">
          {advice.text}
        </p>
      </div>
    </li>
  )
}

function DtcWarningsSkeleton() {
  return (
    <Card>
      <CardContent>
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col gap-5"
        >
          <span className="sr-only">Wczytywanie ostrzeżeń DTC…</span>
          {Array.from({ length: 2 }, (_, index) => (
            <div
              key={index}
              aria-hidden="true"
              className="flex flex-col gap-3"
            >
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-20 w-full" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

function sortTripCodes(
  codes: readonly string[],
  metadataByCode: ReadonlyMap<string, DtcCode>,
): string[] {
  return [...codes].sort((left, right) => {
    const leftSeverity = metadataByCode.get(left)?.severity
    const rightSeverity = metadataByCode.get(right)?.severity
    const leftRank = leftSeverity
      ? DTC_SEVERITY_ORDER[leftSeverity]
      : Number.MAX_SAFE_INTEGER
    const rightRank = rightSeverity
      ? DTC_SEVERITY_ORDER[rightSeverity]
      : Number.MAX_SAFE_INTEGER

    if (leftRank !== rightRank) {
      return leftRank - rightRank
    }
    return left.localeCompare(right)
  })
}

export interface DtcWarningsSectionProps {
  role: TripRole
  title?: string
  trips: Trip[]
  vehicles: readonly Vehicle[]
  isPending: boolean
}

export function DtcWarningsSection({
  role,
  title = "Ostrzeżenia DTC",
  trips,
  vehicles,
  isPending,
}: DtcWarningsSectionProps) {
  const headingId = `${role}-dtc-warnings-heading`
  const uniqueCodes = Array.from(
    new Set(trips.flatMap((trip) => trip.dtc_codes)),
  ).sort()
  const codeQueries = useQueries({
    queries: uniqueCodes.map((code) => getGetDtcQueryOptions(code)),
  })
  const queryByCode = new Map<string, (typeof codeQueries)[number]>()
  uniqueCodes.forEach((code, index) => {
    const query = codeQueries[index]
    if (query) {
      queryByCode.set(code, query)
    }
  })

  const metadataByCode = new Map<string, DtcCode>()
  for (const [code, query] of queryByCode) {
    if (query.data) {
      metadataByCode.set(code, query.data)
    }
  }

  const tripGroups = trips.filter((trip) => trip.dtc_codes.length > 0)

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <h2
        id={headingId}
        className="font-heading text-xl font-semibold tracking-wider uppercase"
      >
        {title}
      </h2>
      {isPending ? (
        <DtcWarningsSkeleton />
      ) : tripGroups.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-1">
            <p className="font-medium">Brak ostrzeżeń DTC</p>
            <p className="text-sm text-muted-foreground">
              Ostatnie trasy nie zgłosiły żadnych kodów DTC.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent>
            <ul className="flex flex-col divide-y divide-border">
              {tripGroups.map((trip) => (
                <li
                  key={trip.id}
                  className="flex flex-col gap-4 py-4 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <h3 className="text-sm font-semibold break-words">
                        {formatTripVehicleLabel(trip, vehicles)}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(trip.start_time)}
                      </p>
                    </div>
                    <Link
                      to={getTripDetailsPath(role, trip.id)}
                      className="shrink-0 text-xs font-semibold tracking-widest text-primary uppercase underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/30"
                    >
                      Trasa #{trip.id}
                    </Link>
                  </div>
                  <ul
                    aria-label={`Ostrzeżenia DTC trasy #${trip.id}`}
                    className="flex flex-col gap-4"
                  >
                    {sortTripCodes(trip.dtc_codes, metadataByCode).map(
                      (code) => {
                        const query = queryByCode.get(code)
                        return (
                          <DtcWarningItem
                            key={code}
                            code={code}
                            entry={query?.data}
                            isPending={query?.isPending ?? false}
                            isError={query?.isError ?? false}
                            isFetching={query?.isFetching ?? false}
                            role={role}
                            onRetry={() => {
                              void query?.refetch()
                            }}
                          />
                        )
                      },
                    )}
                  </ul>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </section>
  )
}
