import { describe, expect, it } from "vitest"

import { ProblemError } from "@/api/problem"

import {
  CREATE_USER_FORBIDDEN_ERROR,
  CREATE_USER_GENERIC_ERROR,
  DUPLICATE_EMAIL_ERROR,
  LAST_ADMIN_ERROR,
  OWN_ACCOUNT_ERROR,
  UPDATE_USER_FORBIDDEN_ERROR,
  UPDATE_USER_GENERIC_ERROR,
  USER_NOT_FOUND_ERROR,
  mapCreateUserError,
  mapUpdateUserError,
} from "./user-errors"

function problem(
  status: number,
  errors?: Array<{ field: string; code: string; message: string }>,
) {
  return new ProblemError({
    type: "urn:drivesense:problem:test",
    title: "Test",
    status,
    errors,
  })
}

describe("mapCreateUserError", () => {
  it("maps a duplicate email conflict to the email field", () => {
    expect(mapCreateUserError(problem(409))).toEqual({
      email: DUPLICATE_EMAIL_ERROR,
    })
  })

  it("maps validation errors to their fields, first error per field", () => {
    expect(
      mapCreateUserError(
        problem(422, [
          {
            field: "email",
            code: "value_error",
            message: "Invalid email address.",
          },
          {
            field: "email",
            code: "value_error",
            message: "Another email error.",
          },
          {
            field: "password",
            code: "string_too_short",
            message: "String should have at least 12 characters",
          },
          {
            field: "role",
            code: "literal_error",
            message: "Input should be 'driver', 'mechanic' or 'admin'",
          },
          {
            field: "other",
            code: "extra_forbidden",
            message: "Unexpected field",
          },
        ]),
      ),
    ).toEqual({
      email: "Nieprawidłowy adres e-mail.",
      password: "Hasło musi mieć od 12 do 128 znaków.",
      role: "Wybierz poprawną rolę.",
      form: "Sprawdź poprawność formularza.",
    })
  })

  it("falls back to a form error for validation without field errors", () => {
    expect(mapCreateUserError(problem(422))).toEqual({
      form: "Sprawdź poprawność formularza.",
    })
  })

  it("maps forbidden responses", () => {
    expect(mapCreateUserError(problem(403))).toEqual({
      form: CREATE_USER_FORBIDDEN_ERROR,
    })
  })

  it("falls back to a generic message for unknown errors", () => {
    expect(mapCreateUserError(problem(500))).toEqual({
      form: CREATE_USER_GENERIC_ERROR,
    })
    expect(mapCreateUserError(new Error("network"))).toEqual({
      form: CREATE_USER_GENERIC_ERROR,
    })
  })
})

describe("mapUpdateUserError", () => {
  it("maps the last active admin conflict to a form error", () => {
    expect(mapUpdateUserError(problem(409))).toEqual({
      form: LAST_ADMIN_ERROR,
    })
  })

  it("maps a missing user to a form error and requests a list refresh", () => {
    expect(mapUpdateUserError(problem(404))).toEqual({
      form: USER_NOT_FOUND_ERROR,
      refreshList: true,
    })
  })

  it("maps own-account validation errors to the changed field", () => {
    expect(
      mapUpdateUserError(
        problem(422, [
          {
            field: "role",
            code: "own_account",
            message: "You cannot change your own role or status.",
          },
        ]),
      ),
    ).toEqual({ role: OWN_ACCOUNT_ERROR })

    expect(
      mapUpdateUserError(
        problem(422, [
          {
            field: "status",
            code: "own_account",
            message: "You cannot change your own role or status.",
          },
        ]),
      ),
    ).toEqual({ status: OWN_ACCOUNT_ERROR })

    expect(
      mapUpdateUserError(
        problem(422, [
          {
            field: "",
            code: "own_account",
            message: "You cannot change your own role or status.",
          },
        ]),
      ),
    ).toEqual({ form: OWN_ACCOUNT_ERROR })
  })

  it("maps field validation errors and unknown errors", () => {
    expect(
      mapUpdateUserError(
        problem(422, [
          { field: "role", code: "literal_error", message: "Bad role" },
          { field: "status", code: "literal_error", message: "Bad status" },
        ]),
      ),
    ).toEqual({
      role: "Wybierz poprawną rolę.",
      status: "Wybierz poprawny status.",
    })

    expect(mapUpdateUserError(problem(422))).toEqual({
      form: "Sprawdź poprawność formularza.",
    })
  })

  it("maps forbidden and generic errors", () => {
    expect(mapUpdateUserError(problem(403))).toEqual({
      form: UPDATE_USER_FORBIDDEN_ERROR,
    })
    expect(mapUpdateUserError(problem(500))).toEqual({
      form: UPDATE_USER_GENERIC_ERROR,
    })
    expect(mapUpdateUserError(new Error("network"))).toEqual({
      form: UPDATE_USER_GENERIC_ERROR,
    })
  })
})
