import { z } from "zod"

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Podaj adres e-mail.")
    .pipe(z.email("Nieprawidłowy adres e-mail.")),
  password: z
    .string()
    .min(1, "Podaj hasło.")
    .max(128, "Hasło może mieć maksymalnie 128 znaków."),
})

export type LoginFormValues = z.infer<typeof loginSchema>
