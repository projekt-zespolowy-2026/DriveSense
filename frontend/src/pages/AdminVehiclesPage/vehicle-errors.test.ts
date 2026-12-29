import { describe, expect, it } from "vitest"

import { ProblemError } from "@/api/problem"

import {
  CREATE_VEHICLE_FORBIDDEN_ERROR,
  CREATE_VEHICLE_GENERIC_ERROR,
  DUPLICATE_VIN_ERROR,
  INVALID_VEHICLE_FORM_ERROR,
  OWNER_NOT_FOUND_ERROR,
  UPDATE_VEHICLE_FORBIDDEN_ERROR,
  UPDATE_VEHICLE_GENERIC_ERROR,
  VEHICLE_NOT_FOUND_ERROR,
  mapCreateVehicleError,
  mapUpdateVehicleError,
} from "./vehicle-errors"
import {
  INVALID_VEHICLE_STATUS_ERROR,
  MAKE_REQUIRED_ERROR,
  MODEL_REQUIRED_ERROR,
  VIN_INVALID_ERROR,
  YEAR_RANGE_ERROR,
} from "./vehicle-schema"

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

describe("mapCreateVehicleError", () => {
  it("maps a duplicate VIN conflict to the VIN field", () => {
    expect(mapCreateVehicleError(problem(409))).toEqual({
      vin: DUPLICATE_VIN_ERROR,
    })
  })

  it("maps validation errors to their fields, first error per field", () => {
    expect(
      mapCreateVehicleError(
        problem(422, [
          {
            field: "vin",
            code: "string_pattern_mismatch",
            message: "String should match pattern",
          },
          {
            field: "vin",
            code: "value_error",
            message: "Another VIN error",
          },
          {
            field: "make",
            code: "missing",
            message: "Field required",
          },
          {
            field: "model",
            code: "missing",
            message: "Field required",
          },
          {
            field: "year",
            code: "less_than_equal",
            message: "Input should be less than or equal to 9999",
          },
          {
            field: "owner_id",
            code: "unknown_user",
            message: "User does not exist.",
          },
          {
            field: "other",
            code: "extra_forbidden",
            message: "Unexpected field",
          },
        ]),
      ),
    ).toEqual({
      vin: VIN_INVALID_ERROR,
      make: MAKE_REQUIRED_ERROR,
      model: MODEL_REQUIRED_ERROR,
      year: YEAR_RANGE_ERROR,
      owner_id: OWNER_NOT_FOUND_ERROR,
      form: INVALID_VEHICLE_FORM_ERROR,
    })
  })

  it("maps forbidden, unexpected and empty validation errors", () => {
    expect(mapCreateVehicleError(problem(403))).toEqual({
      form: CREATE_VEHICLE_FORBIDDEN_ERROR,
    })
    expect(mapCreateVehicleError(problem(422))).toEqual({
      form: INVALID_VEHICLE_FORM_ERROR,
    })
    expect(mapCreateVehicleError(new Error("network"))).toEqual({
      form: CREATE_VEHICLE_GENERIC_ERROR,
    })
  })
})

describe("mapUpdateVehicleError", () => {
  it("maps missing vehicles to a form error with a list refresh", () => {
    expect(mapUpdateVehicleError(problem(404))).toEqual({
      form: VEHICLE_NOT_FOUND_ERROR,
      refreshList: true,
    })
  })

  it("maps validation errors to their fields including status", () => {
    expect(
      mapUpdateVehicleError(
        problem(422, [
          {
            field: "make",
            code: "missing",
            message: "Field required",
          },
          {
            field: "model",
            code: "missing",
            message: "Field required",
          },
          {
            field: "year",
            code: "greater_than_equal",
            message: "Input should be greater than or equal to 0",
          },
          {
            field: "owner_id",
            code: "unknown_user",
            message: "User does not exist.",
          },
          {
            field: "status",
            code: "literal_error",
            message: "Input should be 'active' or 'inactive'",
          },
        ]),
      ),
    ).toEqual({
      make: MAKE_REQUIRED_ERROR,
      model: MODEL_REQUIRED_ERROR,
      year: YEAR_RANGE_ERROR,
      owner_id: OWNER_NOT_FOUND_ERROR,
      status: INVALID_VEHICLE_STATUS_ERROR,
    })
  })

  it("maps forbidden, unexpected and empty validation errors", () => {
    expect(mapUpdateVehicleError(problem(403))).toEqual({
      form: UPDATE_VEHICLE_FORBIDDEN_ERROR,
    })
    expect(mapUpdateVehicleError(problem(422))).toEqual({
      form: INVALID_VEHICLE_FORM_ERROR,
    })
    expect(mapUpdateVehicleError(new Error("network"))).toEqual({
      form: UPDATE_VEHICLE_GENERIC_ERROR,
    })
  })
})
