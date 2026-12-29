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

export interface UpdateUserFormErrors {
  role?: string
  status?: string
  form?: string
  refreshList?: boolean
}

export const UPDATE_USER_GENERIC_ERROR =
  "Nie udało się zapisać zmian. Spróbuj ponownie."
export const LAST_ADMIN_ERROR =
  "Nie można odebrać uprawnień ostatniemu aktywnemu administratorowi."
export const OWN_ACCOUNT_ERROR =
  "Nie możesz zmienić własnej roli ani statusu."
export const USER_NOT_FOUND_ERROR =
  "Użytkownik nie istnieje lub nie został znaleziony. Odśwież listę i spróbuj ponownie."
export const UPDATE_USER_FORBIDDEN_ERROR =
  "Brak uprawnień do zmiany użytkowników."

const INVALID_EMAIL_ERROR = "Nieprawidłowy adres e-mail."
const INVALID_PASSWORD_ERROR = "Hasło musi mieć od 12 do 128 znaków."
const INVALID_ROLE_ERROR = "Wybierz poprawną rolę."
const INVALID_STATUS_ERROR = "Wybierz poprawny status."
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

export function mapUpdateUserError(error: unknown): UpdateUserFormErrors {
  if (!isProblemError(error)) {
    return { form: UPDATE_USER_GENERIC_ERROR }
  }

  switch (error.status) {
    case 409:
      return { form: LAST_ADMIN_ERROR }
    case 404:
      return { form: USER_NOT_FOUND_ERROR, refreshList: true }
    case 403:
      return { form: UPDATE_USER_FORBIDDEN_ERROR }
    case 422: {
      const errors: UpdateUserFormErrors = {}

      for (const fieldError of error.errors ?? []) {
        if (fieldError.code === "own_account") {
          if (fieldError.field === "role") {
            errors.role ??= OWN_ACCOUNT_ERROR
          } else if (fieldError.field === "status") {
            errors.status ??= OWN_ACCOUNT_ERROR
          } else {
            errors.form ??= OWN_ACCOUNT_ERROR
          }
          continue
        }

        switch (fieldError.field) {
          case "role":
            errors.role ??= INVALID_ROLE_ERROR
            break
          case "status":
            errors.status ??= INVALID_STATUS_ERROR
            break
          default:
            errors.form ??= INVALID_FORM_ERROR
        }
      }

      if (!errors.role && !errors.status && !errors.form) {
        errors.form = INVALID_FORM_ERROR
      }

      return errors
    }
    default:
      return { form: UPDATE_USER_GENERIC_ERROR }
  }
}
