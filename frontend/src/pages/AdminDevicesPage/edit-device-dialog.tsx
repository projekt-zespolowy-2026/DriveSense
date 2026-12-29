import { useState, type FormEvent } from "react"

import { useUpdateDevice } from "@/api/generated"
import type { Device, DeviceUpdate } from "@/api/generated/model"
import { useAllVehicles } from "@/api/lookups"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/toast"

import {
  mapUpdateDeviceError,
  type UpdateDeviceFormErrors,
} from "./device-errors"
import { DeviceVehicleSelect } from "./device-vehicle-select"

export interface EditDeviceDialogProps {
  device: Device
  onClose: () => void
  onUpdated: (device: Device) => void
  onRefreshList: () => void
}

export function EditDeviceDialog({
  device,
  onClose,
  onUpdated,
  onRefreshList,
}: EditDeviceDialogProps) {
  const initialVehicleValue =
    device.vehicle_id === null ? "" : String(device.vehicle_id)
  const [vehicleValue, setVehicleValue] = useState(initialVehicleValue)
  const [errors, setErrors] = useState<UpdateDeviceFormErrors>({})
  const vehiclesQuery = useAllVehicles()

  const hasChanges = vehicleValue !== initialVehicleValue

  const mutation = useUpdateDevice({
    mutation: {
      onSuccess: (updated) => {
        toast.add({
          type: "success",
          title: "Urządzenie zaktualizowane",
          description: `Przypisanie urządzenia ${updated.device_id} zostało zapisane.`,
        })
        onUpdated(updated)
      },
      onError: (error) => {
        const { refreshList, ...formErrors } = mapUpdateDeviceError(error)
        if (refreshList) {
          onRefreshList()
        }
        setErrors(formErrors)
      },
    },
  })

  const isSubmitting = mutation.isPending

  function clearFieldError(field: keyof UpdateDeviceFormErrors) {
    setErrors((current) => {
      if (!current[field] && !current.form) {
        return current
      }
      return { ...current, [field]: undefined, form: undefined }
    })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting || !hasChanges) {
      return
    }

    const data: DeviceUpdate = {
      vehicle_id: vehicleValue === "" ? null : Number(vehicleValue),
    }
    setErrors({})
    mutation.mutate({ devicePk: device.id, data })
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && !isSubmitting) {
      onClose()
    }
  }

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={!isSubmitting}>
        <form
          noValidate
          aria-busy={isSubmitting || undefined}
          className="flex flex-col gap-6"
          onSubmit={handleSubmit}
        >
          <DialogHeader>
            <DialogTitle>Edytuj urządzenie</DialogTitle>
            <DialogDescription>
              Zmień pojazd przypisany do urządzenia {device.device_id}.
            </DialogDescription>
          </DialogHeader>

          {errors.form && (
            <Alert variant="destructive">
              <AlertTitle>Nie udało się zapisać zmian</AlertTitle>
              <AlertDescription>{errors.form}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-device-id">Identyfikator urządzenia</Label>
              <Input
                id="edit-device-id"
                type="text"
                value={device.device_id}
                readOnly
                aria-describedby="edit-device-id-hint"
                className="font-mono"
              />
              <p
                id="edit-device-id-hint"
                className="text-xs text-muted-foreground"
              >
                Identyfikatora urządzenia nie można zmienić.
              </p>
            </div>

            <DeviceVehicleSelect
              id="edit-device-vehicle"
              value={vehicleValue}
              vehicles={vehiclesQuery.data}
              currentVehicleId={device.vehicle_id}
              disabled={isSubmitting}
              error={errors.vehicle_id}
              onChange={(value) => {
                setVehicleValue(value)
                clearFieldError("vehicle_id")
              }}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={onClose}
            >
              Anuluj
            </Button>
            <Button type="submit" disabled={isSubmitting || !hasChanges}>
              Zapisz
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
