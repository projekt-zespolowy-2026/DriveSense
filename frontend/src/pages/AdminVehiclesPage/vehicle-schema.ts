import { z } from "zod"

import type { VehicleStatus } from "@/api/generated/model"

export const VEHICLE_STATUSES = [
  "active",
  "inactive",
] as const satisfies readonly VehicleStatus[]

export const MIN_VEHICLE_YEAR = 1886
export const MAX_VEHICLE_YEAR = new Date().getFullYear() + 1
export const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/

export const VIN_REQUIRED_ERROR = "Podaj numer VIN."
export const VIN_INVALID_ERROR =
  "VIN musi mieć 17 znaków (bez liter I, O, Q) i składać się z wielkich liter i cyfr."
export const MAKE_REQUIRED_ERROR = "Podaj markę."
export const MODEL_REQUIRED_ERROR = "Podaj model."
export const YEAR_REQUIRED_ERROR = "Podaj rok produkcji."
export const YEAR_INTEGER_ERROR = "Rok produkcji musi być liczbą całkowitą."
export const YEAR_RANGE_ERROR = `Rok produkcji musi mieścić się w zakresie ${MIN_VEHICLE_YEAR}–${MAX_VEHICLE_YEAR}.`
export const INVALID_VEHICLE_STATUS_ERROR = "Wybierz poprawny status."

const vehicleDetailsShape = {
  make: z.string().trim().min(1, MAKE_REQUIRED_ERROR),
  model: z.string().trim().min(1, MODEL_REQUIRED_ERROR),
  year: z
    .string()
    .trim()
    .min(1, YEAR_REQUIRED_ERROR)
    .regex(/^\d+$/, YEAR_INTEGER_ERROR)
    .refine((value) => {
      const year = Number(value)
      return year >= MIN_VEHICLE_YEAR && year <= MAX_VEHICLE_YEAR
    }, YEAR_RANGE_ERROR),
}

export const createVehicleSchema = z.object({
  vin: z
    .string()
    .trim()
    .min(1, VIN_REQUIRED_ERROR)
    .transform((value) => value.toUpperCase())
    .pipe(z.string().regex(VIN_PATTERN, VIN_INVALID_ERROR)),
  ...vehicleDetailsShape,
})

export const editVehicleSchema = z.object({
  ...vehicleDetailsShape,
  status: z.enum(VEHICLE_STATUSES, INVALID_VEHICLE_STATUS_ERROR),
})

export type CreateVehicleFormValues = z.input<typeof createVehicleSchema>
export type EditVehicleFormValues = z.input<typeof editVehicleSchema>
