import { describe, expect, it } from "vitest"

import { ProblemError } from "@/api/problem"

import { mapImportError } from "./import-errors"

describe("mapImportError", () => {
  it("maps 415 to a clear unsupported-type message", () => {
    expect(mapImportError(new ProblemError({ status: 415, title: "Unsupported Media Type", type: "about:blank" }))).toEqual({
      title: "Nieobsługiwany typ pliku",
      description: "Dozwolone są pliki JSON (application/json) i CSV (text/csv).",
      fieldErrors: [],
    })
  })

  it("maps 422 with Problem.errors to field errors", () => {
    const errors = [
      {
        field: "telemetry[0].load",
        code: "less_than_equal",
        message: "Input should be less than or equal to 100.",
      },
    ]
    expect(
      mapImportError(
        new ProblemError({
          status: 422,
          title: "Validation failed",
          type: "urn:drivesense:problem:validation",
          errors,
        }),
      ),
    ).toEqual({
      title: "Plik zawiera nieprawidłowe dane",
      description: "Popraw wskazane pola i spróbuj ponownie.",
      fieldErrors: errors,
    })
  })

  it("falls back to detail when a 422 response has no field errors", () => {
    expect(
      mapImportError(
        new ProblemError({
          status: 422,
          title: "Validation failed",
          type: "urn:drivesense:problem:validation",
          detail: "One or more fields are invalid.",
        }),
      ),
    ).toEqual({
      title: "Nie udało się zaimportować trasy",
      description: "One or more fields are invalid.",
      fieldErrors: [],
    })
  })

  it("maps 409 conflict and 400 bad request to readable messages", () => {
    expect(
      mapImportError(
        new ProblemError({ status: 409, title: "Conflict", type: "about:blank" }),
      ).title,
    ).toBe("Trasa już istnieje z inną treścią")
    expect(
      mapImportError(
        new ProblemError({
          status: 400,
          title: "Bad Request",
          type: "about:blank",
          detail: "CSV header must be: device_id,vin",
        }),
      ),
    ).toEqual({
      title: "Nie udało się odczytać pliku",
      description: "CSV header must be: device_id,vin",
      fieldErrors: [],
    })
  })

  it("maps 403 and non-Problem errors safely", () => {
    expect(
      mapImportError(
        new ProblemError({ status: 403, title: "Forbidden", type: "about:blank" }),
      ).title,
    ).toBe("Brak uprawnień do importu tras")
    expect(mapImportError(new Error("network down"))).toEqual({
      title: "Nie udało się zaimportować trasy",
      description: "Spróbuj ponownie za chwilę.",
      fieldErrors: [],
    })
  })
})
