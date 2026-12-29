import { useState, type FormEvent } from "react"

import { useCreateDevice } from "@/api/generated"
import type { DeviceCreate, DeviceWithToken } from "@/api/generated/model"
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
  mapCreateDeviceError,
  type DeviceFormErrors,
} from "./device-errors"
import { registerDeviceSchema } from "./device-schema"
import { DeviceVehicleSelect } from "./device-vehicle-select"

export interface RegisterDeviceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onRegistered: (device: DeviceWithToken) => void
}

export function RegisterDeviceDialog({
  open,
  onOpenChange,
  onRegistered,
}: RegisterDeviceDialogProps) {
  const [deviceId, setDeviceId] = useState("")
  const [vehicleValue, setVehicleValue] = useState("")
  const [errors, setErrors] = useState<DeviceFormErrors>({})
  const vehiclesQuery = useAllVehicles()

  const mutation = useCreateDevice({
    mutation: {
      onSuccess: (device) => {
        toast.add({
          type: "success",
          title: "Urządzenie zarejestrowane",
          description: `Urządzenie ${device.device_id} zostało zarejestrowane.`,
        })
        clearFields()
        onRegistered(device)
      },
      onError: (error) => {
        setErrors(mapCreateDeviceError(error))
      },
    },
  })

  const isSubmitting = mutation.isPending

  function clearFields() {
    setDeviceId("")
    setVehicleValue("")
    setErrors({})
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && isSubmitting) {
      return
    }
    if (!nextOpen) {
      clearFields()
      mutation.reset()
    }
    onOpenChange(nextOpen)
  }

  function clearFieldError(field: keyof DeviceFormErrors) {
    setErrors((current) => {
      if (!current[field] && !current.form) {
        return current
      }
      return { ...current, [field]: undefined, form: undefined }
    })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting) {
      return
    }

    const parsed = registerDeviceSchema.safeParse({ device_id: deviceId })
    if (!parsed.success) {
      const fieldErrors: DeviceFormErrors = {}
      for (const issue of parsed.error.issues) {
        const field = issue.path[0]
        if (field === "device_id" && !fieldErrors.device_id) {
          fieldErrors.device_id = issue.message
        }
      }
      setErrors(fieldErrors)
      return
    }

    setErrors({})
    const data: DeviceCreate = { device_id: parsed.data.device_id }
    if (vehicleValue !== "") {
      data.vehicle_id = Number(vehicleValue)
    }
    mutation.mutate({ data })
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={!isSubmitting}>
        <form
          noValidate
          aria-busy={isSubmitting || undefined}
          className="flex flex-col gap-6"
          onSubmit={handleSubmit}
        >
          <DialogHeader>
            <DialogTitle>Zarejestruj urządzenie</DialogTitle>
            <DialogDescription>
              Zarejestruj nowe urządzenie ESP32 i opcjonalnie przypisz je do
              pojazdu. Token zostanie pokazany tylko raz po rejestracji.
            </DialogDescription>
          </DialogHeader>

          {errors.form && (
            <Alert variant="destructive">
              <AlertTitle>Nie udało się zarejestrować urządzenia</AlertTitle>
              <AlertDescription>{errors.form}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="register-device-id">
                Identyfikator urządzenia
              </Label>
              <Input
                id="register-device-id"
                type="text"
                autoComplete="off"
                value={deviceId}
                disabled={isSubmitting}
                aria-invalid={errors.device_id ? true : undefined}
                aria-describedby={
                  errors.device_id ? "register-device-id-error" : undefined
                }
                onChange={(event) => {
                  setDeviceId(event.target.value)
                  clearFieldError("device_id")
                }}
              />
              {errors.device_id && (
                <p
                  id="register-device-id-error"
                  className="text-xs text-destructive"
                >
                  {errors.device_id}
                </p>
              )}
            </div>

            <DeviceVehicleSelect
              id="register-device-vehicle"
              value={vehicleValue}
              vehicles={vehiclesQuery.data}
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
              onClick={() => handleOpenChange(false)}
            >
              Anuluj
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              Zarejestruj urządzenie
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
