import { isProblemError } from "@/api/problem"

export interface CreateUserFormErrors {
  email?: string
  password?: string
  role?: string
  form?: string
}

export const CREATE_USER_GENERIC_ERROR =
  "Nie udało się utworzyć użytkownika. Spróbuj ponownie."
export const DUPLICATE_EMAIL_ERROR =
  "Istnieje już użytkownik z tym adresem e-mail."
export const CREATE_USER_FORBIDDEN_ERROR =
  "Brak uprawnień do tworzenia użytkowników."

const INVALID_EMAIL_ERROR = "Nieprawidłowy adres e-mail."
const INVALID_PASSWORD_ERROR = "Hasło musi mieć od 12 do 128 znaków."
const INVALID_ROLE_ERROR = "Wybierz poprawną rolę."
const INVALID_FORM_ERROR = "Sprawdź poprawność formularza."

export function mapCreateUserError(error: unknown): CreateUserFormErrors {
  if (!isProblemError(error)) {
    return { form: CREATE_USER_GENERIC_ERROR }
  }

  switch (error.status) {
    case 409:
      return { email: DUPLICATE_EMAIL_ERROR }
    case 403:
      return { form: CREATE_USER_FORBIDDEN_ERROR }
    case 422: {
      const errors: CreateUserFormErrors = {}

      for (const fieldError of error.errors ?? []) {
        switch (fieldError.field) {
          case "email":
            errors.email ??= INVALID_EMAIL_ERROR
            break
          case "password":
            errors.password ??= INVALID_PASSWORD_ERROR
            break
          case "role":
            errors.role ??= INVALID_ROLE_ERROR
            break
          default:
            errors.form ??= INVALID_FORM_ERROR
        }
      }

      if (!errors.email && !errors.password && !errors.role && !errors.form) {
        errors.form = INVALID_FORM_ERROR
      }

      return errors
    }
    default:
      return { form: CREATE_USER_GENERIC_ERROR }
  }
}
