import { useState, type FormEvent } from "react"

import { useCreateVehicle } from "@/api/generated"
import type { Vehicle, VehicleCreate } from "@/api/generated/model"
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

import {
  mapCreateVehicleError,
  type VehicleFormErrors,
} from "./vehicle-errors"
import { VehicleOwnerSelect } from "./vehicle-owner-select"
import { createVehicleSchema } from "./vehicle-schema"

export interface CreateVehicleDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (vehicle: Vehicle) => void
}

export function CreateVehicleDialog({
  open,
  onOpenChange,
  onCreated,
}: CreateVehicleDialogProps) {
  const [vin, setVin] = useState("")
  const [make, setMake] = useState("")
  const [model, setModel] = useState("")
  const [year, setYear] = useState("")
  const [ownerValue, setOwnerValue] = useState("")
  const [errors, setErrors] = useState<VehicleFormErrors>({})
  const usersQuery = useAllUsers()

  const mutation = useCreateVehicle({
    mutation: {
      onSuccess: (vehicle) => {
        toast.add({
          type: "success",
          title: "Pojazd dodany",
          description: `Pojazd ${vehicle.make} ${vehicle.model} (${vehicle.vin}) został dodany.`,
        })
        clearFields()
        onCreated(vehicle)
      },
      onError: (error) => {
        setErrors(mapCreateVehicleError(error))
      },
    },
  })

  const isSubmitting = mutation.isPending

  function clearFields() {
    setVin("")
    setMake("")
    setModel("")
    setYear("")
    setOwnerValue("")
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

  function clearFieldError(field: keyof VehicleFormErrors) {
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

    const parsed = createVehicleSchema.safeParse({ vin, make, model, year })
    if (!parsed.success) {
      const fieldErrors: VehicleFormErrors = {}
      for (const issue of parsed.error.issues) {
        const field = issue.path[0]
        if (
          (field === "vin" ||
            field === "make" ||
            field === "model" ||
            field === "year") &&
          !fieldErrors[field]
        ) {
          fieldErrors[field] = issue.message
        }
      }
      setErrors(fieldErrors)
      return
    }

    setErrors({})
    const data: VehicleCreate = {
      vin: parsed.data.vin,
      make: parsed.data.make,
      model: parsed.data.model,
      year: Number(parsed.data.year),
    }
    if (ownerValue !== "") {
      data.owner_id = Number(ownerValue)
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
            <DialogTitle>Dodaj pojazd</DialogTitle>
            <DialogDescription>
              Dodaj pojazd do systemu. VIN musi mieć 17 znaków (bez liter I, O,
              Q).
            </DialogDescription>
          </DialogHeader>

          {errors.form && (
            <Alert variant="destructive">
              <AlertTitle>Nie udało się dodać pojazdu</AlertTitle>
              <AlertDescription>{errors.form}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-vehicle-vin">VIN</Label>
              <Input
                id="create-vehicle-vin"
                type="text"
                autoComplete="off"
                value={vin}
                disabled={isSubmitting}
                aria-invalid={errors.vin ? true : undefined}
                aria-describedby={
                  errors.vin ? "create-vehicle-vin-error" : undefined
                }
                onChange={(event) => {
                  setVin(event.target.value.toUpperCase())
                  clearFieldError("vin")
                }}
              />
              {errors.vin && (
                <p
                  id="create-vehicle-vin-error"
                  className="text-xs text-destructive"
                >
                  {errors.vin}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-vehicle-make">Marka</Label>
              <Input
                id="create-vehicle-make"
                type="text"
                autoComplete="off"
                value={make}
                disabled={isSubmitting}
                aria-invalid={errors.make ? true : undefined}
                aria-describedby={
                  errors.make ? "create-vehicle-make-error" : undefined
                }
                onChange={(event) => {
                  setMake(event.target.value)
                  clearFieldError("make")
                }}
              />
              {errors.make && (
                <p
                  id="create-vehicle-make-error"
                  className="text-xs text-destructive"
                >
                  {errors.make}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-vehicle-model">Model</Label>
              <Input
                id="create-vehicle-model"
                type="text"
                autoComplete="off"
                value={model}
                disabled={isSubmitting}
                aria-invalid={errors.model ? true : undefined}
                aria-describedby={
                  errors.model ? "create-vehicle-model-error" : undefined
                }
                onChange={(event) => {
                  setModel(event.target.value)
                  clearFieldError("model")
                }}
              />
              {errors.model && (
                <p
                  id="create-vehicle-model-error"
                  className="text-xs text-destructive"
                >
                  {errors.model}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-vehicle-year">Rok produkcji</Label>
              <Input
                id="create-vehicle-year"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={year}
                disabled={isSubmitting}
                aria-invalid={errors.year ? true : undefined}
                aria-describedby={
                  errors.year ? "create-vehicle-year-error" : undefined
                }
                onChange={(event) => {
                  setYear(event.target.value)
                  clearFieldError("year")
                }}
              />
              {errors.year && (
                <p
                  id="create-vehicle-year-error"
                  className="text-xs text-destructive"
                >
                  {errors.year}
                </p>
              )}
            </div>

            <VehicleOwnerSelect
              id="create-vehicle-owner"
              value={ownerValue}
              users={usersQuery.data}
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
              onClick={() => handleOpenChange(false)}
            >
              Anuluj
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              Dodaj pojazd
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
