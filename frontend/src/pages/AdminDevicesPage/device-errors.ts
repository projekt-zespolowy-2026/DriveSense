import { isProblemError } from "@/api/problem"

import { DEVICE_ID_INVALID_ERROR } from "./device-schema"

export interface DeviceFormErrors {
  device_id?: string
  vehicle_id?: string
  status?: string
  form?: string
}

export const REGISTER_DEVICE_GENERIC_ERROR =
  "Nie udało się zarejestrować urządzenia. Spróbuj ponownie."
export const REGISTER_DEVICE_FORBIDDEN_ERROR =
  "Brak uprawnień do rejestrowania urządzeń."
export const DUPLICATE_DEVICE_ID_ERROR =
  "Urządzenie o tym identyfikatorze już istnieje."
export const DEVICE_VEHICLE_NOT_FOUND_ERROR = "Wybrany pojazd nie istnieje."
export const INVALID_DEVICE_STATUS_ERROR = "Wybierz poprawny status."
export const INVALID_DEVICE_FORM_ERROR = "Sprawdź poprawność formularza."
export const UPDATE_DEVICE_GENERIC_ERROR =
  "Nie udało się zapisać zmian. Spróbuj ponownie."
export const UPDATE_DEVICE_FORBIDDEN_ERROR =
  "Brak uprawnień do edycji urządzeń."
export const DEVICE_NOT_FOUND_ERROR =
  "Urządzenie nie istnieje lub nie zostało znalezione. Odśwież listę i spróbuj ponownie."
export const ROTATE_DEVICE_TOKEN_GENERIC_ERROR =
  "Nie udało się wygenerować nowego tokenu. Spróbuj ponownie."
export const ROTATE_DEVICE_TOKEN_FORBIDDEN_ERROR =
  "Brak uprawnień do zmiany tokenu urządzenia."

export function mapCreateDeviceError(error: unknown): DeviceFormErrors {
  if (!isProblemError(error)) {
    return { form: REGISTER_DEVICE_GENERIC_ERROR }
  }

  switch (error.status) {
    case 409:
      return { device_id: DUPLICATE_DEVICE_ID_ERROR }
    case 403:
      return { form: REGISTER_DEVICE_FORBIDDEN_ERROR }
    case 422: {
      const errors: DeviceFormErrors = {}

      for (const fieldError of error.errors ?? []) {
        switch (fieldError.field) {
          case "device_id":
            errors.device_id ??= DEVICE_ID_INVALID_ERROR
            break
          case "vehicle_id":
            errors.vehicle_id ??= DEVICE_VEHICLE_NOT_FOUND_ERROR
            break
          case "status":
            errors.status ??= INVALID_DEVICE_STATUS_ERROR
            break
          default:
            errors.form ??= INVALID_DEVICE_FORM_ERROR
        }
      }

      if (
        !errors.device_id &&
        !errors.vehicle_id &&
        !errors.status &&
        !errors.form
      ) {
        errors.form = INVALID_DEVICE_FORM_ERROR
      }

      return errors
    }
    default:
      return { form: REGISTER_DEVICE_GENERIC_ERROR }
  }
}

export interface UpdateDeviceFormErrors extends DeviceFormErrors {
  refreshList?: boolean
}

export function mapUpdateDeviceError(
  error: unknown,
): UpdateDeviceFormErrors {
  if (!isProblemError(error)) {
    return { form: UPDATE_DEVICE_GENERIC_ERROR }
  }

  switch (error.status) {
    case 404:
      return { form: DEVICE_NOT_FOUND_ERROR, refreshList: true }
    case 403:
      return { form: UPDATE_DEVICE_FORBIDDEN_ERROR }
    case 422: {
      const errors: UpdateDeviceFormErrors = {}

      for (const fieldError of error.errors ?? []) {
        switch (fieldError.field) {
          case "device_id":
            errors.device_id ??= DEVICE_ID_INVALID_ERROR
            break
          case "vehicle_id":
            errors.vehicle_id ??= DEVICE_VEHICLE_NOT_FOUND_ERROR
            break
          case "status":
            errors.status ??= INVALID_DEVICE_STATUS_ERROR
            break
          default:
            errors.form ??= INVALID_DEVICE_FORM_ERROR
        }
      }

      if (
        !errors.device_id &&
        !errors.vehicle_id &&
        !errors.status &&
        !errors.form
      ) {
        errors.form = INVALID_DEVICE_FORM_ERROR
      }

      return errors
    }
    default:
      return { form: UPDATE_DEVICE_GENERIC_ERROR }
  }
}

export interface RotateDeviceTokenFormErrors {
  form?: string
  refreshList?: boolean
}

export function mapRotateDeviceTokenError(
  error: unknown,
): RotateDeviceTokenFormErrors {
  if (!isProblemError(error)) {
    return { form: ROTATE_DEVICE_TOKEN_GENERIC_ERROR }
  }

  switch (error.status) {
    case 404:
      return { form: DEVICE_NOT_FOUND_ERROR, refreshList: true }
    case 403:
      return { form: ROTATE_DEVICE_TOKEN_FORBIDDEN_ERROR }
    case 422:
      return { form: INVALID_DEVICE_FORM_ERROR }
    default:
      return { form: ROTATE_DEVICE_TOKEN_GENERIC_ERROR }
  }
}
