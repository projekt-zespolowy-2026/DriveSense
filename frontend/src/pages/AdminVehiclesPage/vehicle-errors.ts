import { isProblemError } from "@/api/problem"

import {
  INVALID_VEHICLE_STATUS_ERROR,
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
export const INVALID_VEHICLE_FORM_ERROR = "Sprawdź poprawność formularza."
export const UPDATE_VEHICLE_GENERIC_ERROR =
  "Nie udało się zapisać zmian. Spróbuj ponownie."
export const UPDATE_VEHICLE_FORBIDDEN_ERROR =
  "Brak uprawnień do edycji pojazdów."
export const VEHICLE_NOT_FOUND_ERROR =
  "Pojazd nie istnieje lub nie został znaleziony. Odśwież listę i spróbuj ponownie."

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

export interface UpdateVehicleFormErrors extends VehicleFormErrors {
  refreshList?: boolean
}

export function mapUpdateVehicleError(
  error: unknown,
): UpdateVehicleFormErrors {
  if (!isProblemError(error)) {
    return { form: UPDATE_VEHICLE_GENERIC_ERROR }
  }

  switch (error.status) {
    case 404:
      return { form: VEHICLE_NOT_FOUND_ERROR, refreshList: true }
    case 403:
      return { form: UPDATE_VEHICLE_FORBIDDEN_ERROR }
    case 422: {
      const errors: UpdateVehicleFormErrors = {}

      for (const fieldError of error.errors ?? []) {
        switch (fieldError.field) {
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
      return { form: UPDATE_VEHICLE_GENERIC_ERROR }
  }
}
