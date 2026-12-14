import { isProblemError } from "@/api/problem"

export const INVALID_CREDENTIALS_MESSAGE = "Nieprawidłowy e-mail lub hasło."
export const GENERIC_LOGIN_ERROR_MESSAGE =
  "Nie udało się zalogować. Spróbuj ponownie."

export interface LoginFormErrors {
  email?: string
  password?: string
  form?: string
}

export function mapLoginError(error: unknown): LoginFormErrors {
  if (!isProblemError(error)) {
    return { form: GENERIC_LOGIN_ERROR_MESSAGE }
  }

  if (error.status === 401) {
    return { form: INVALID_CREDENTIALS_MESSAGE }
  }

  if (error.status === 422) {
    const errors: LoginFormErrors = {}

    for (const fieldError of error.errors ?? []) {
      if (fieldError.field === "email") {
        errors.email ??= fieldError.message
      } else if (fieldError.field === "password") {
        errors.password ??= fieldError.message
      } else {
        errors.form ??= GENERIC_LOGIN_ERROR_MESSAGE
      }
    }

    if (!errors.email && !errors.password && !errors.form) {
      errors.form = GENERIC_LOGIN_ERROR_MESSAGE
    }

    return errors
  }

  return { form: GENERIC_LOGIN_ERROR_MESSAGE }
}
