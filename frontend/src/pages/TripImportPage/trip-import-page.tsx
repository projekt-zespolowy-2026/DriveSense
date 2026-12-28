import { useId, useRef, useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router"

import { useImportTripFile } from "@/api/trip-import"
import { getRoleHomePath } from "@/auth/role-home"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/toast"
import {
  EXAMPLE_CSV_FILENAME,
  formatFileSize,
  getImportResultPath,
  IMPORT_FILE_ACCEPT,
  validateImportFile,
  type ImportContentType,
  type ImportRole,
} from "@/lib/trip-import"
import { cn } from "@/lib/utils"

import exampleCsv from "../../../../data/trips/trip_fault_p0115.example.csv?raw"

import { mapImportError } from "./import-errors"

const BACK_LINK_LABELS: Record<ImportRole, string> = {
  mechanic: "Wróć do panelu mechanika",
  admin: "Wróć do panelu administratora",
}

const EXAMPLE_CSV_DATA_URL = `data:text/csv;charset=utf-8,${encodeURIComponent(exampleCsv)}`

interface SelectedImportFile {
  file: File
  contentType: ImportContentType
}

export interface TripImportPageProps {
  role: ImportRole
}

export function TripImportPage({ role }: TripImportPageProps) {
  const inputId = useId()
  const hintId = `${inputId}-hint`
  const errorId = `${inputId}-error`
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const mutation = useImportTripFile()
  const [selectedFile, setSelectedFile] = useState<SelectedImportFile | null>(
    null,
  )
  const [validationError, setValidationError] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [isReading, setIsReading] = useState(false)

  const isSubmitting = isReading || mutation.isPending
  const importError = mutation.isError ? mapImportError(mutation.error) : null

  function handleFile(file: File) {
    mutation.reset()
    const validation = validateImportFile(file)
    if (!validation.ok) {
      setSelectedFile(null)
      setValidationError(validation.message)
      return
    }
    setValidationError(null)
    setSelectedFile({ file, contentType: validation.contentType })
  }

  function clearFile() {
    setSelectedFile(null)
    setValidationError(null)
    mutation.reset()
    if (inputRef.current) {
      inputRef.current.value = ""
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedFile || isSubmitting) {
      return
    }

    setIsReading(true)
    let body: string
    try {
      body = await selectedFile.file.text()
    } catch {
      setValidationError("Nie udało się odczytać pliku.")
      return
    } finally {
      setIsReading(false)
    }

    mutation.mutate(
      { body, contentType: selectedFile.contentType },
      {
        onSuccess: (result) => {
          toast.add(
            result.duplicate
              ? {
                  type: "info",
                  title: "Trasa już istnieje",
                  description: `Ta trasa została wcześniej zaimportowana. Otwieram istniejącą trasę #${result.trip.id}.`,
                }
              : {
                  type: "success",
                  title: "Trasa zaimportowana",
                  description: `Trasa #${result.trip.id} została dodana.`,
                },
          )
          navigate(getImportResultPath(role, result.trip.id), {
            replace: true,
          })
        },
      },
    )
  }

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link
          to={getRoleHomePath(role)}
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "w-fit",
          )}
        >
          {BACK_LINK_LABELS[role]}
        </Link>
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
            Importer tras
          </h1>
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            Wgraj trasę z pliku JSON lub CSV. Plik zostanie rozpoznany po
            rozszerzeniu, a maksymalny rozmiar to 2 MB.
          </p>
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Wybierz plik z trasą</CardTitle>
          <CardDescription>
            Przeciągnij i upuść plik w wyznaczonym miejscu albo wybierz go z
            dysku.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            noValidate
            aria-busy={isSubmitting || undefined}
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              void handleSubmit(event)
            }}
          >
            <div
              role="group"
              aria-label="Strefa upuszczania pliku"
              aria-describedby={hintId}
              data-drag-active={dragActive || undefined}
              className={cn(
                "flex flex-col items-center gap-3 rounded-sm border border-dashed px-4 py-8 text-center transition-colors",
                dragActive ? "border-primary bg-muted/60" : "border-border",
              )}
              onDragEnter={(event) => {
                event.preventDefault()
                if (!isSubmitting) {
                  setDragActive(true)
                }
              }}
              onDragOver={(event) => {
                event.preventDefault()
                if (!isSubmitting) {
                  setDragActive(true)
                }
              }}
              onDragLeave={() => {
                setDragActive(false)
              }}
              onDrop={(event) => {
                event.preventDefault()
                setDragActive(false)
                if (isSubmitting) {
                  return
                }
                const file = event.dataTransfer.files?.[0]
                if (file) {
                  handleFile(file)
                }
              }}
            >
              <p id={hintId} className="text-sm text-muted-foreground">
                Przeciągnij i upuść plik .json lub .csv tutaj
              </p>
              <Label htmlFor={inputId} className="sr-only">
                Plik z trasą (JSON lub CSV)
              </Label>
              <input
                ref={inputRef}
                id={inputId}
                type="file"
                accept={IMPORT_FILE_ACCEPT}
                className="sr-only"
                disabled={isSubmitting}
                aria-describedby={
                  validationError ? `${hintId} ${errorId}` : hintId
                }
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) {
                    handleFile(file)
                  }
                  event.target.value = ""
                }}
              />
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => {
                  inputRef.current?.click()
                }}
              >
                Wybierz plik
              </Button>
            </div>

            {validationError && (
              <Alert variant="destructive" id={errorId}>
                <AlertTitle>Nieprawidłowy plik</AlertTitle>
                <AlertDescription>{validationError}</AlertDescription>
              </Alert>
            )}

            {importError && (
              <Alert variant="destructive">
                <AlertTitle>{importError.title}</AlertTitle>
                <AlertDescription>
                  {importError.description && <p>{importError.description}</p>}
                  {importError.fieldErrors.length > 0 && (
                    <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
                      {importError.fieldErrors.map((fieldError, index) => (
                        <li key={`${fieldError.field}:${fieldError.code}:${index}`}>
                          <code className="font-mono text-xs break-all">
                            {fieldError.field}
                          </code>
                          {": "}
                          {fieldError.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </AlertDescription>
              </Alert>
            )}

            {selectedFile && (
              <div className="flex flex-col gap-3 rounded-sm border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-medium break-all">
                    {selectedFile.file.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatFileSize(selectedFile.file.size)} ·{" "}
                    {selectedFile.contentType === "application/json"
                      ? "JSON"
                      : "CSV"}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-fit"
                  disabled={isSubmitting}
                  onClick={clearFile}
                >
                  Usuń plik
                </Button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                disabled={!selectedFile || isSubmitting}
                aria-busy={isSubmitting || undefined}
                className="w-fit"
              >
                {isSubmitting ? "Importowanie…" : "Importuj trasę"}
              </Button>
              {!selectedFile && (
                <span className="text-xs text-muted-foreground">
                  Wybierz plik, aby kontynuować.
                </span>
              )}
            </div>

            <p className="text-sm text-muted-foreground">
              Nie masz pliku z trasą?{" "}
              <a
                href={EXAMPLE_CSV_DATA_URL}
                download={EXAMPLE_CSV_FILENAME}
                className="font-medium text-primary underline underline-offset-4 hover:no-underline"
              >
                Pobierz przykładowy plik CSV
              </a>
            </p>
          </form>
        </CardContent>
      </Card>
    </section>
  )
}
