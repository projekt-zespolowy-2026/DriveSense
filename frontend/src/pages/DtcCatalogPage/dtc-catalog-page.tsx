import { Link, useSearchParams } from "react-router"

import { useListDtc } from "@/api/generated"
import type { DtcSeverity } from "@/api/generated/model"
import { DtcSeverityBadge } from "@/components/DtcSeverityBadge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
  DTC_CATALOG_PAGE_SIZE,
  DTC_SEVERITIES,
  DTC_SEVERITY_LABELS,
  parseDtcSeverity,
} from "@/lib/dtc-format"
import { getDtcDetailsPath } from "@/lib/trip-format"

const POSITIVE_INTEGER_PATTERN = /^[1-9]\d*$/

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

function DtcCatalogSkeleton() {
  return (
    <Card>
      <CardContent>
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col gap-4"
        >
          <span className="sr-only">Wczytywanie katalogu DTC…</span>
          {Array.from({ length: DTC_CATALOG_PAGE_SIZE }, (_, index) => (
            <div
              key={index}
              aria-hidden="true"
              className="grid grid-cols-2 gap-4 sm:grid-cols-[0.6fr_2fr_0.8fr_0.6fr]"
            >
              <Skeleton className="h-5 w-16" />
              <Skeleton className="h-5 w-56 max-w-full" />
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-5 w-16" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export function DtcCatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const page = parsePositiveInteger(searchParams.get("page")) ?? 1
  const severity = parseDtcSeverity(searchParams.get("severity"))
  const offset = (page - 1) * DTC_CATALOG_PAGE_SIZE

  const dtcQuery = useListDtc({
    limit: DTC_CATALOG_PAGE_SIZE,
    offset,
    ...(severity !== undefined ? { severity } : {}),
  })

  function updateParams(updates: {
    page?: number
    severity?: DtcSeverity | null
  }) {
    const next = new URLSearchParams(searchParams)

    if (updates.page !== undefined) {
      if (updates.page <= 1) {
        next.delete("page")
      } else {
        next.set("page", String(updates.page))
      }
    }

    if (updates.severity !== undefined) {
      if (updates.severity === null) {
        next.delete("severity")
      } else {
        next.set("severity", updates.severity)
      }
    }

    setSearchParams(next)
  }

  function handleSeverityChange(value: string) {
    const nextSeverity = parseDtcSeverity(value)
    updateParams({ severity: nextSeverity ?? null, page: 1 })
  }

  function renderCatalogBody() {
    if (dtcQuery.isPending) {
      return <DtcCatalogSkeleton />
    }

    if (dtcQuery.isError) {
      return (
        <div className="flex flex-col gap-4">
          <Alert variant="destructive">
            <AlertTitle>Nie udało się wczytać katalogu DTC</AlertTitle>
            <AlertDescription>
              Wystąpił problem z pobraniem listy kodów DTC. Spróbuj ponownie.
            </AlertDescription>
          </Alert>
          <Button
            type="button"
            className="w-fit"
            disabled={dtcQuery.isFetching}
            aria-busy={dtcQuery.isFetching || undefined}
            onClick={() => {
              void dtcQuery.refetch()
            }}
          >
            Spróbuj ponownie
          </Button>
        </div>
      )
    }

    const data = dtcQuery.data
    const items = data?.items ?? []
    const total = data?.total ?? 0
    const limit =
      data && data.limit > 0 ? data.limit : DTC_CATALOG_PAGE_SIZE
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
              <CardTitle>Brak kodów na tej stronie</CardTitle>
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

      if (severity !== undefined) {
        return (
          <Card>
            <CardHeader>
              <CardTitle>Brak kodów o wybranej wadze</CardTitle>
              <CardDescription>
                Dla wybranego poziomu ważności nie znaleziono żadnych kodów.
                Wyczyść filtr, aby zobaczyć cały katalog.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => updateParams({ severity: null, page: 1 })}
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
            <CardTitle>Brak kodów DTC</CardTitle>
            <CardDescription>Katalog kodów DTC jest pusty.</CardDescription>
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
                  <TableHead>Kod</TableHead>
                  <TableHead>Opis</TableHead>
                  <TableHead>Poziom ważności</TableHead>
                  <TableHead className="text-right">Szczegóły</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((entry) => (
                  <TableRow key={entry.code}>
                    <TableCell className="font-mono font-medium">
                      {entry.code}
                    </TableCell>
                    <TableCell className="min-w-56 whitespace-normal">
                      {entry.description_pl}
                    </TableCell>
                    <TableCell>
                      <DtcSeverityBadge severity={entry.severity} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Link
                        to={getDtcDetailsPath("mechanic", entry.code)}
                        aria-label={`Szczegóły kodu ${entry.code}`}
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

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
          Katalog DTC
        </h1>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          Przeglądaj katalog kodów diagnostycznych, filtruj według poziomu
          ważności i przechodź do szczegółów.
        </p>
      </header>

      <div className="flex w-full flex-col gap-1.5 sm:max-w-sm">
        <Label htmlFor="dtc-severity-filter">Poziom ważności</Label>
        <select
          id="dtc-severity-filter"
          value={severity ?? ""}
          onChange={(event) => handleSeverityChange(event.target.value)}
          className="h-10 w-full min-w-0 border border-transparent border-b-input bg-transparent px-0 py-1 text-base transition-[color,border-color] outline-none focus-visible:border-b-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
        >
          <option value="">Wszystkie poziomy</option>
          {DTC_SEVERITIES.map((value) => (
            <option key={value} value={value}>
              {DTC_SEVERITY_LABELS[value]}
            </option>
          ))}
        </select>
      </div>

      {renderCatalogBody()}
    </section>
  )
}
