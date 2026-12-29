import { z } from "zod"

export const DEVICE_ID_MAX_LENGTH = 64

export const DEVICE_ID_REQUIRED_ERROR = "Podaj identyfikator urządzenia."
export const DEVICE_ID_TOO_LONG_ERROR = `Identyfikator urządzenia może mieć maksymalnie ${DEVICE_ID_MAX_LENGTH} znaki.`
export const DEVICE_ID_INVALID_ERROR =
  "Identyfikator urządzenia jest nieprawidłowy."

export const registerDeviceSchema = z.object({
  device_id: z
    .string()
    .trim()
    .min(1, DEVICE_ID_REQUIRED_ERROR)
    .max(DEVICE_ID_MAX_LENGTH, DEVICE_ID_TOO_LONG_ERROR),
})

export type RegisterDeviceFormValues = z.input<typeof registerDeviceSchema>
