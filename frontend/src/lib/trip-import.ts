export const MAX_IMPORT_FILE_SIZE_BYTES = 2 * 1024 * 1024
export const IMPORT_FILE_ACCEPT = ".json,.csv,application/json,text/csv"
export const EXAMPLE_CSV_FILENAME = "trip_fault_p0115.example.csv"

export type ImportContentType = "application/json" | "text/csv"
export type ImportRole = "mechanic" | "admin"

export interface ImportFileCandidate {
  name: string
  size: number
}

export type ImportFileValidation =
  | { ok: true; contentType: ImportContentType }
  | { ok: false; message: string }

export const IMPORT_FORMAT_ERROR =
  "Nieobsługiwany format pliku. Wybierz plik .json lub .csv."
export const IMPORT_EMPTY_FILE_ERROR = "Plik jest pusty."
export const IMPORT_TOO_LARGE_ERROR = `Plik jest za duży. Maksymalny rozmiar to ${formatFileSize(MAX_IMPORT_FILE_SIZE_BYTES)}.`

export function getImportContentType(
  fileName: string,
): ImportContentType | null {
  const lowerName = fileName.toLowerCase()
  if (lowerName.endsWith(".json")) {
    return "application/json"
  }
  if (lowerName.endsWith(".csv")) {
    return "text/csv"
  }
  return null
}

export function validateImportFile(
  file: ImportFileCandidate,
): ImportFileValidation {
  const contentType = getImportContentType(file.name)
  if (!contentType) {
    return { ok: false, message: IMPORT_FORMAT_ERROR }
  }
  if (file.size === 0) {
    return { ok: false, message: IMPORT_EMPTY_FILE_ERROR }
  }
  if (file.size > MAX_IMPORT_FILE_SIZE_BYTES) {
    return { ok: false, message: IMPORT_TOO_LARGE_ERROR }
  }
  return { ok: true, contentType }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`
  }
  if (bytes < 1024 * 1024) {
    return `${formatDecimal(bytes / 1024)} KB`
  }
  return `${formatDecimal(bytes / (1024 * 1024))} MB`
}

function formatDecimal(value: number): string {
  if (Number.isInteger(value)) {
    return String(value)
  }
  return value.toFixed(1).replace(".", ",")
}

export function getRoleImportPath(role: ImportRole): string {
  return `/${role}/import`
}

export function getImportResultPath(role: ImportRole, tripId: number): string {
  return `/${role}/trips/${tripId}`
}
