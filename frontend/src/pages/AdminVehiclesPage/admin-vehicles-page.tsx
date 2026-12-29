import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useSearchParams } from "react-router"

import { useListVehicles } from "@/api/generated"
import type { Vehicle } from "@/api/generated/model"
import { useAllUsers } from "@/api/lookups"
import { RetryableAlert } from "@/components/RetryableAlert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
  formatVehicleOwner,
  VEHICLE_STATUS_LABELS,
  VEHICLES_PAGE_SIZE,
} from "@/lib/vehicle-format"

import { CreateVehicleDialog } from "./create-vehicle-dialog"
import { EditVehicleDialog } from "./edit-vehicle-dialog"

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

function formatVehicleName(vehicle: Vehicle): string {
  const name = [vehicle.make, vehicle.model]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ")
  return name || "—"
}

function AdminVehiclesSkeleton() {
  return (
    <Card>
      <CardContent>
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col gap-4"
        >
          <span className="sr-only">Wczytywanie listy pojazdów…</span>
          {Array.from({ length: 5 }, (_, index) => (
            <div
              key={index}
              aria-hidden="true"
              className="grid grid-cols-2 gap-4 sm:grid-cols-[2fr_2fr_1fr_2fr_1fr_auto]"
            >
              <Skeleton className="h-5 w-40 max-w-full" />
              <Skeleton className="h-5 w-32 max-w-full" />
              <Skeleton className="h-5 w-12" />
              <Skeleton className="h-5 w-36 max-w-full" />
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-5 w-16" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export function AdminVehiclesPage() {
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [createOpen, setCreateOpen] = useState(false)
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null)
  const page = parsePositiveInteger(searchParams.get("page")) ?? 1
  const offset = (page - 1) * VEHICLES_PAGE_SIZE

  const vehiclesQuery = useListVehicles({
    limit: VEHICLES_PAGE_SIZE,
    offset,
  })
  const usersQuery = useAllUsers()

  function refreshVehicles() {
    void queryClient.invalidateQueries({ queryKey: ["/api/v1/vehicles"] })
  }

  function updatePage(nextPage: number) {
    const next = new URLSearchParams(searchParams)
    if (nextPage <= 1) {
      next.delete("page")
    } else {
      next.set("page", String(nextPage))
    }
    setSearchParams(next)
  }

  function handleVehicleCreated() {
    const currentTotal = vehiclesQuery.data?.total ?? 0
    const targetPage = Math.floor(currentTotal / VEHICLES_PAGE_SIZE) + 1
    refreshVehicles()
    setCreateOpen(false)
    updatePage(targetPage)
  }

  function handleVehicleUpdated() {
    refreshVehicles()
    setEditingVehicle(null)
  }

  function renderVehiclesBody() {
    if (vehiclesQuery.isPending) {
      return <AdminVehiclesSkeleton />
    }

    if (vehiclesQuery.isError) {
      return (
        <RetryableAlert
          title="Nie udało się wczytać pojazdów"
          description="Wystąpił problem z pobraniem listy pojazdów. Spróbuj ponownie."
          isFetching={vehiclesQuery.isFetching}
          onRetry={() => {
            void vehiclesQuery.refetch()
          }}
        />
      )
    }

    const data = vehiclesQuery.data
    const items = data?.items ?? []
    const total = data?.total ?? 0
    const limit =
      data && data.limit > 0 ? data.limit : VEHICLES_PAGE_SIZE
    const responseOffset = Math.max(0, data?.offset ?? offset)
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const currentPage = Math.floor(responseOffset / limit) + 1
    const isOutOfRange =
      items.length === 0 && total > 0 && responseOffset >= total

    if (items.length === 0) {
      if (isOutOfRange) {
        const availablePages =
          totalPages === 1 ? "1" : `1–${totalPages}`
        return (
          <Card>
            <CardHeader>
              <CardTitle>Brak pojazdów na tej stronie</CardTitle>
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
                onClick={() => updatePage(1)}
              >
                Przejdź do pierwszej strony
              </Button>
            </CardContent>
          </Card>
        )
      }

      return (
        <Card>
          <CardHeader>
            <CardTitle>Brak pojazdów</CardTitle>
            <CardDescription>
              Nie znaleziono żadnych pojazdów do wyświetlenia.
            </CardDescription>
          </CardHeader>
        </Card>
      )
    }

    const users = usersQuery.data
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
                  <TableHead>VIN</TableHead>
                  <TableHead>Marka i model</TableHead>
                  <TableHead>Rok</TableHead>
                  <TableHead>Właściciel</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Akcje</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((vehicle) => (
                  <TableRow key={vehicle.id}>
                    <TableCell className="font-mono whitespace-nowrap">
                      {vehicle.vin}
                    </TableCell>
                    <TableCell>{formatVehicleName(vehicle)}</TableCell>
                    <TableCell>{vehicle.year}</TableCell>
                    <TableCell className="whitespace-normal break-all">
                      {formatVehicleOwner(vehicle.owner_id, users)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          vehicle.status === "active" ? "default" : "secondary"
                        }
                      >
                        {VEHICLE_STATUS_LABELS[vehicle.status]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        aria-label={`Edytuj pojazd ${vehicle.vin}`}
                        onClick={() => setEditingVehicle(vehicle)}
                      >
                        Edytuj
                      </Button>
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
              onClick={() => updatePage(currentPage - 1)}
            >
              Poprzednia
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasNext}
              onClick={() => updatePage(currentPage + 1)}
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
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
            Pojazdy
          </h1>
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            Przeglądaj pojazdy w systemie, ich dane oraz przypisanych
            właścicieli.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          className="w-fit"
          onClick={() => setCreateOpen(true)}
        >
          Dodaj pojazd
        </Button>
      </header>

      {renderVehiclesBody()}

      <CreateVehicleDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={handleVehicleCreated}
      />

      {editingVehicle && (
        <EditVehicleDialog
          key={editingVehicle.id}
          vehicle={editingVehicle}
          onClose={() => setEditingVehicle(null)}
          onUpdated={handleVehicleUpdated}
          onRefreshList={refreshVehicles}
        />
      )}
    </section>
  )
}
