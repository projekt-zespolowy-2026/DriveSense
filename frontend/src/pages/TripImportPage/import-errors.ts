import type { FieldError } from "@/api/generated/model"
import { isProblemError } from "@/api/problem"

export interface ImportErrorView {
  title: string
  description?: string
  fieldErrors: FieldError[]
}

const GENERIC_TITLE = "Nie udało się zaimportować trasy"
const GENERIC_DESCRIPTION = "Spróbuj ponownie za chwilę."

export function mapImportError(error: unknown): ImportErrorView {
  if (!isProblemError(error)) {
    return {
      title: GENERIC_TITLE,
      description: GENERIC_DESCRIPTION,
      fieldErrors: [],
    }
  }

  switch (error.status) {
    case 400:
      return {
        title: "Nie udało się odczytać pliku",
        description:
          error.detail ??
          "Upewnij się, że plik jest poprawnym plikiem JSON lub CSV.",
        fieldErrors: [],
      }
    case 403:
      return {
        title: "Brak uprawnień do importu tras",
        description:
          "Import tras jest dostępny tylko dla mechanika i administratora.",
        fieldErrors: [],
      }
    case 409:
      return {
        title: "Trasa już istnieje z inną treścią",
        description:
          "Dla tego urządzenia i czasu rozpoczęcia zapisano już trasę o innych danych.",
        fieldErrors: [],
      }
    case 415:
      return {
        title: "Nieobsługiwany typ pliku",
        description:
          "Dozwolone są pliki JSON (application/json) i CSV (text/csv).",
        fieldErrors: [],
      }
    case 422: {
      const fieldErrors = error.errors ?? []
      if (fieldErrors.length > 0) {
        return {
          title: "Plik zawiera nieprawidłowe dane",
          description: "Popraw wskazane pola i spróbuj ponownie.",
          fieldErrors,
        }
      }
      return {
        title: GENERIC_TITLE,
        description: error.detail ?? error.title,
        fieldErrors: [],
      }
    }
    default:
      return {
        title: GENERIC_TITLE,
        description: error.detail ?? GENERIC_DESCRIPTION,
        fieldErrors: [],
      }
  }
}
