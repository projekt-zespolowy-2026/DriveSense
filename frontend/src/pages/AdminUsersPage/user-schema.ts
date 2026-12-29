import { z } from "zod"

import type { UserRole } from "@/api/generated/model"

export const USER_ROLES = [
  "driver",
  "mechanic",
  "admin",
] as const satisfies readonly UserRole[]

export const createUserSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Podaj adres e-mail.")
    .pipe(z.email("Nieprawidłowy adres e-mail.")),
  password: z
    .string()
    .min(1, "Podaj hasło.")
    .min(12, "Hasło musi mieć co najmniej 12 znaków.")
    .max(128, "Hasło może mieć maksymalnie 128 znaków."),
  role: z.enum(USER_ROLES, "Wybierz poprawną rolę."),
})

export type CreateUserFormValues = z.infer<typeof createUserSchema>
