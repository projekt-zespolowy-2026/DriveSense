import { useState, type FormEvent } from "react"

import { useUpdateVehicle } from "@/api/generated"
import type {
  Vehicle,
  VehicleStatus,
  VehicleUpdate,
} from "@/api/generated/model"
import { useAllUsers } from "@/api/lookups"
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
import { VEHICLE_STATUS_LABELS } from "@/lib/vehicle-format"

import {
  mapUpdateVehicleError,
  type UpdateVehicleFormErrors,
} from "./vehicle-errors"
import { VehicleOwnerSelect } from "./vehicle-owner-select"
import { editVehicleSchema, VEHICLE_STATUSES } from "./vehicle-schema"

export interface EditVehicleDialogProps {
  vehicle: Vehicle
  onClose: () => void
  onUpdated: (vehicle: Vehicle) => void
  onRefreshList: () => void
}

export function EditVehicleDialog({
  vehicle,
  onClose,
  onUpdated,
  onRefreshList,
}: EditVehicleDialogProps) {
  const [make, setMake] = useState(vehicle.make)
  const [model, setModel] = useState(vehicle.model)
  const [year, setYear] = useState(String(vehicle.year))
  const [status, setStatus] = useState<VehicleStatus>(vehicle.status)
  const [ownerValue, setOwnerValue] = useState(
    vehicle.owner_id === null ? "" : String(vehicle.owner_id),
  )
  const [errors, setErrors] = useState<UpdateVehicleFormErrors>({})
  const usersQuery = useAllUsers()

  const hasChanges =
    make !== vehicle.make ||
    model !== vehicle.model ||
    year !== String(vehicle.year) ||
    status !== vehicle.status ||
    ownerValue !==
      (vehicle.owner_id === null ? "" : String(vehicle.owner_id))

  const mutation = useUpdateVehicle({
    mutation: {
      onSuccess: (updated) => {
        toast.add({
          type: "success",
          title: "Pojazd zaktualizowany",
          description: `Dane pojazdu ${updated.vin} zostały zapisane.`,
        })
        onUpdated(updated)
      },
      onError: (error) => {
        const { refreshList, ...formErrors } = mapUpdateVehicleError(error)
        if (refreshList) {
          onRefreshList()
        }
        setErrors(formErrors)
      },
    },
  })

  const isSubmitting = mutation.isPending

  function clearFieldError(field: keyof UpdateVehicleFormErrors) {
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

    const parsed = editVehicleSchema.safeParse({
      make,
      model,
      year,
      status,
    })
    if (!parsed.success) {
      const fieldErrors: UpdateVehicleFormErrors = {}
      for (const issue of parsed.error.issues) {
        const field = issue.path[0]
        if (
          (field === "make" ||
            field === "model" ||
            field === "year" ||
            field === "status") &&
          !fieldErrors[field]
        ) {
          fieldErrors[field] = issue.message
        }
      }
      setErrors(fieldErrors)
      return
    }

    const data: VehicleUpdate = {}
    if (parsed.data.make !== vehicle.make) {
      data.make = parsed.data.make
    }
    if (parsed.data.model !== vehicle.model) {
      data.model = parsed.data.model
    }
    if (Number(parsed.data.year) !== vehicle.year) {
      data.year = Number(parsed.data.year)
    }
    if (parsed.data.status !== vehicle.status) {
      data.status = parsed.data.status
    }
    const ownerId = ownerValue === "" ? null : Number(ownerValue)
    if (ownerId !== vehicle.owner_id) {
      data.owner_id = ownerId
    }

    if (Object.keys(data).length === 0) {
      return
    }

    setErrors({})
    mutation.mutate({ vehicleId: vehicle.id, data })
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
            <DialogTitle>Edytuj pojazd</DialogTitle>
            <DialogDescription>
              Zmień dane pojazdu {vehicle.vin} lub jego status.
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
              <Label htmlFor="edit-vehicle-vin">VIN</Label>
              <Input
                id="edit-vehicle-vin"
                type="text"
                value={vehicle.vin}
                readOnly
                aria-describedby="edit-vehicle-vin-hint"
              />
              <p
                id="edit-vehicle-vin-hint"
                className="text-xs text-muted-foreground"
              >
                VIN nie może być zmieniony.
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-vehicle-make">Marka</Label>
              <Input
                id="edit-vehicle-make"
                type="text"
                autoComplete="off"
                value={make}
                disabled={isSubmitting}
                aria-invalid={errors.make ? true : undefined}
                aria-describedby={
                  errors.make ? "edit-vehicle-make-error" : undefined
                }
                onChange={(event) => {
                  setMake(event.target.value)
                  clearFieldError("make")
                }}
              />
              {errors.make && (
                <p
                  id="edit-vehicle-make-error"
                  className="text-xs text-destructive"
                >
                  {errors.make}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-vehicle-model">Model</Label>
              <Input
                id="edit-vehicle-model"
                type="text"
                autoComplete="off"
                value={model}
                disabled={isSubmitting}
                aria-invalid={errors.model ? true : undefined}
                aria-describedby={
                  errors.model ? "edit-vehicle-model-error" : undefined
                }
                onChange={(event) => {
                  setModel(event.target.value)
                  clearFieldError("model")
                }}
              />
              {errors.model && (
                <p
                  id="edit-vehicle-model-error"
                  className="text-xs text-destructive"
                >
                  {errors.model}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-vehicle-year">Rok produkcji</Label>
              <Input
                id="edit-vehicle-year"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={year}
                disabled={isSubmitting}
                aria-invalid={errors.year ? true : undefined}
                aria-describedby={
                  errors.year ? "edit-vehicle-year-error" : undefined
                }
                onChange={(event) => {
                  setYear(event.target.value)
                  clearFieldError("year")
                }}
              />
              {errors.year && (
                <p
                  id="edit-vehicle-year-error"
                  className="text-xs text-destructive"
                >
                  {errors.year}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-vehicle-status">Status</Label>
              <select
                id="edit-vehicle-status"
                value={status}
                disabled={isSubmitting}
                aria-invalid={errors.status ? true : undefined}
                aria-describedby={
                  errors.status ? "edit-vehicle-status-error" : undefined
                }
                className="h-10 w-full min-w-0 border border-transparent border-b-input bg-transparent px-0 py-1 text-base transition-[color,border-color] outline-none focus-visible:border-b-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
                onChange={(event) => {
                  setStatus(event.target.value as VehicleStatus)
                  clearFieldError("status")
                }}
              >
                {VEHICLE_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {VEHICLE_STATUS_LABELS[value]}
                  </option>
                ))}
              </select>
              {errors.status && (
                <p
                  id="edit-vehicle-status-error"
                  className="text-xs text-destructive"
                >
                  {errors.status}
                </p>
              )}
            </div>

            <VehicleOwnerSelect
              id="edit-vehicle-owner"
              value={ownerValue}
              users={usersQuery.data}
              currentOwnerId={vehicle.owner_id}
              disabled={isSubmitting}
              error={errors.owner_id}
              onChange={(value) => {
                setOwnerValue(value)
                clearFieldError("owner_id")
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
