import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useSearchParams } from "react-router"

import { useListDevices } from "@/api/generated"
import type {
  Device,
  DeviceStatus,
  DeviceWithToken,
} from "@/api/generated/model"
import { useAllVehicles } from "@/api/lookups"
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
  DEVICE_STATUS_LABELS,
  DEVICES_PAGE_SIZE,
  formatDeviceLastSeen,
  formatDeviceVehicle,
} from "@/lib/device-format"

import { DeviceStatusDialog } from "./device-status-dialog"
import { DeviceTokenDialog } from "./device-token-dialog"
import { EditDeviceDialog } from "./edit-device-dialog"
import { RegisterDeviceDialog } from "./register-device-dialog"
import { RotateDeviceTokenDialog } from "./rotate-device-token-dialog"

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

function AdminDevicesSkeleton() {
  return (
    <Card>
      <CardContent>
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col gap-4"
        >
          <span className="sr-only">Wczytywanie listy urządzeń…</span>
          {Array.from({ length: 5 }, (_, index) => (
            <div
              key={index}
              aria-hidden="true"
              className="grid grid-cols-2 gap-4 sm:grid-cols-[2fr_2fr_1fr_2fr_auto]"
            >
              <Skeleton className="h-5 w-32 max-w-full" />
              <Skeleton className="h-5 w-44 max-w-full" />
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-5 w-36 max-w-full" />
              <Skeleton className="h-5 w-16" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export function AdminDevicesPage() {
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [registerOpen, setRegisterOpen] = useState(false)
  const [editingDevice, setEditingDevice] = useState<Device | null>(null)
  const [statusChange, setStatusChange] = useState<{
    device: Device
    target: DeviceStatus
  } | null>(null)
  const [rotatingDevice, setRotatingDevice] = useState<Device | null>(null)
  const [issuedToken, setIssuedToken] = useState<{
    deviceId: string
    token: string
  } | null>(null)
  const page = parsePositiveInteger(searchParams.get("page")) ?? 1
  const offset = (page - 1) * DEVICES_PAGE_SIZE

  const devicesQuery = useListDevices({
    limit: DEVICES_PAGE_SIZE,
    offset,
  })
  const vehiclesQuery = useAllVehicles()

  function refreshDevices() {
    void queryClient.invalidateQueries({ queryKey: ["/api/v1/devices"] })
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

  function handleDeviceRegistered(device: DeviceWithToken) {
    const currentTotal = devicesQuery.data?.total ?? 0
    const targetPage = Math.floor(currentTotal / DEVICES_PAGE_SIZE) + 1
    refreshDevices()
    setRegisterOpen(false)
    updatePage(targetPage)
    setIssuedToken({ deviceId: device.device_id, token: device.token })
  }

  function handleDeviceUpdated() {
    refreshDevices()
    setEditingDevice(null)
  }

  function handleDeviceStatusUpdated() {
    refreshDevices()
    setStatusChange(null)
  }

  function handleDeviceRotated(device: DeviceWithToken) {
    setRotatingDevice(null)
    setIssuedToken({ deviceId: device.device_id, token: device.token })
  }

  function renderDevicesBody() {
    if (devicesQuery.isPending) {
      return <AdminDevicesSkeleton />
    }

    if (devicesQuery.isError) {
      return (
        <RetryableAlert
          title="Nie udało się wczytać urządzeń"
          description="Wystąpił problem z pobraniem listy urządzeń. Spróbuj ponownie."
          isFetching={devicesQuery.isFetching}
          onRetry={() => {
            void devicesQuery.refetch()
          }}
        />
      )
    }

    const data = devicesQuery.data
    const items = data?.items ?? []
    const total = data?.total ?? 0
    const limit = data && data.limit > 0 ? data.limit : DEVICES_PAGE_SIZE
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
              <CardTitle>Brak urządzeń na tej stronie</CardTitle>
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
            <CardTitle>Brak urządzeń</CardTitle>
            <CardDescription>
              Nie znaleziono żadnych urządzeń do wyświetlenia.
            </CardDescription>
          </CardHeader>
        </Card>
      )
    }

    const vehicles = vehiclesQuery.data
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
                  <TableHead>Identyfikator</TableHead>
                  <TableHead>Pojazd</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Ostatnio widziane</TableHead>
                  <TableHead className="text-right">Akcje</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((device) => (
                  <TableRow key={device.id}>
                    <TableCell className="font-mono whitespace-nowrap">
                      {device.device_id}
                    </TableCell>
                    <TableCell className="whitespace-normal break-all">
                      {formatDeviceVehicle(device.vehicle_id, vehicles)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          device.status === "active" ? "default" : "secondary"
                        }
                      >
                        {DEVICE_STATUS_LABELS[device.status]}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatDeviceLastSeen(device.last_seen_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          aria-label={`Edytuj urządzenie ${device.device_id}`}
                          onClick={() => setEditingDevice(device)}
                        >
                          Edytuj
                        </Button>
                        {device.status === "active" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            aria-label={`Odwołaj urządzenie ${device.device_id}`}
                            onClick={() =>
                              setStatusChange({
                                device,
                                target: "revoked",
                              })
                            }
                          >
                            Odwołaj
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            aria-label={`Przywróć urządzenie ${device.device_id}`}
                            onClick={() =>
                              setStatusChange({
                                device,
                                target: "active",
                              })
                            }
                          >
                            Przywróć
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          aria-label={`Nowy token urządzenia ${device.device_id}`}
                          onClick={() => setRotatingDevice(device)}
                        >
                          Nowy token
                        </Button>
                      </div>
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
            Urządzenia
          </h1>
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            Przeglądaj urządzenia, ich przypisanie do pojazdów oraz status.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          className="w-fit"
          onClick={() => setRegisterOpen(true)}
        >
          Zarejestruj urządzenie
        </Button>
      </header>

      {renderDevicesBody()}

      <RegisterDeviceDialog
        open={registerOpen}
        onOpenChange={setRegisterOpen}
        onRegistered={handleDeviceRegistered}
      />

      {editingDevice && (
        <EditDeviceDialog
          key={editingDevice.id}
          device={editingDevice}
          onClose={() => setEditingDevice(null)}
          onUpdated={handleDeviceUpdated}
          onRefreshList={refreshDevices}
        />
      )}

      {statusChange && (
        <DeviceStatusDialog
          key={`${statusChange.device.id}-${statusChange.target}`}
          device={statusChange.device}
          targetStatus={statusChange.target}
          onClose={() => setStatusChange(null)}
          onUpdated={handleDeviceStatusUpdated}
          onRefreshList={refreshDevices}
        />
      )}

      {rotatingDevice && (
        <RotateDeviceTokenDialog
          key={rotatingDevice.id}
          device={rotatingDevice}
          onClose={() => setRotatingDevice(null)}
          onRotated={handleDeviceRotated}
          onRefreshList={refreshDevices}
        />
      )}

      {issuedToken && (
        <DeviceTokenDialog
          deviceId={issuedToken.deviceId}
          token={issuedToken.token}
          onClose={() => setIssuedToken(null)}
        />
      )}
    </section>
  )
}
