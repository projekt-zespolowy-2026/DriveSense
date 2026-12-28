import { useId, useRef, useState } from "react"
import { Link } from "react-router"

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
import {
  EXAMPLE_CSV_FILENAME,
  formatFileSize,
  IMPORT_FILE_ACCEPT,
  validateImportFile,
  type ImportContentType,
  type ImportRole,
} from "@/lib/trip-import"
import { cn } from "@/lib/utils"

import exampleCsv from "../../../../data/trips/trip_fault_p0115.example.csv?raw"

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
  const [selectedFile, setSelectedFile] = useState<SelectedImportFile | null>(
    null,
  )
  const [validationError, setValidationError] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)

  function handleFile(file: File) {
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
    if (inputRef.current) {
      inputRef.current.value = ""
    }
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
        <CardContent className="flex flex-col gap-4">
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
              setDragActive(true)
            }}
            onDragOver={(event) => {
              event.preventDefault()
              setDragActive(true)
            }}
            onDragLeave={() => {
              setDragActive(false)
            }}
            onDrop={(event) => {
              event.preventDefault()
              setDragActive(false)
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
                onClick={clearFile}
              >
                Usuń plik
              </Button>
            </div>
          )}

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
        </CardContent>
      </Card>
    </section>
  )
}
