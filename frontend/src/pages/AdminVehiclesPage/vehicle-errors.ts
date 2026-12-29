import { isProblemError } from "@/api/problem"

import {
  MAKE_REQUIRED_ERROR,
  MODEL_REQUIRED_ERROR,
  VIN_INVALID_ERROR,
  YEAR_RANGE_ERROR,
} from "./vehicle-schema"

export interface VehicleFormErrors {
  vin?: string
  make?: string
  model?: string
  year?: string
  owner_id?: string
  status?: string
  form?: string
}

export const CREATE_VEHICLE_GENERIC_ERROR =
  "Nie udało się dodać pojazdu. Spróbuj ponownie."
export const DUPLICATE_VIN_ERROR =
  "Pojazd z tym numerem VIN już istnieje."
export const CREATE_VEHICLE_FORBIDDEN_ERROR =
  "Brak uprawnień do dodawania pojazdów."
export const OWNER_NOT_FOUND_ERROR = "Wybrany właściciel nie istnieje."
export const INVALID_VEHICLE_STATUS_ERROR = "Wybierz poprawny status."
export const INVALID_VEHICLE_FORM_ERROR = "Sprawdź poprawność formularza."

export function mapCreateVehicleError(error: unknown): VehicleFormErrors {
  if (!isProblemError(error)) {
    return { form: CREATE_VEHICLE_GENERIC_ERROR }
  }

  switch (error.status) {
    case 409:
      return { vin: DUPLICATE_VIN_ERROR }
    case 403:
      return { form: CREATE_VEHICLE_FORBIDDEN_ERROR }
    case 422: {
      const errors: VehicleFormErrors = {}

      for (const fieldError of error.errors ?? []) {
        switch (fieldError.field) {
          case "vin":
            errors.vin ??= VIN_INVALID_ERROR
            break
          case "make":
            errors.make ??= MAKE_REQUIRED_ERROR
            break
          case "model":
            errors.model ??= MODEL_REQUIRED_ERROR
            break
          case "year":
            errors.year ??= YEAR_RANGE_ERROR
            break
          case "owner_id":
            errors.owner_id ??= OWNER_NOT_FOUND_ERROR
            break
          case "status":
            errors.status ??= INVALID_VEHICLE_STATUS_ERROR
            break
          default:
            errors.form ??= INVALID_VEHICLE_FORM_ERROR
        }
      }

      if (
        !errors.vin &&
        !errors.make &&
        !errors.model &&
        !errors.year &&
        !errors.owner_id &&
        !errors.status &&
        !errors.form
      ) {
        errors.form = INVALID_VEHICLE_FORM_ERROR
      }

      return errors
    }
    default:
      return { form: CREATE_VEHICLE_GENERIC_ERROR }
  }
}
