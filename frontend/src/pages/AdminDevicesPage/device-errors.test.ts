import { describe, expect, it } from "vitest"

import { ProblemError } from "@/api/problem"

import {
  DEVICE_NOT_FOUND_ERROR,
  DEVICE_VEHICLE_NOT_FOUND_ERROR,
  DUPLICATE_DEVICE_ID_ERROR,
  INVALID_DEVICE_FORM_ERROR,
  INVALID_DEVICE_STATUS_ERROR,
  REGISTER_DEVICE_FORBIDDEN_ERROR,
  REGISTER_DEVICE_GENERIC_ERROR,
  ROTATE_DEVICE_TOKEN_FORBIDDEN_ERROR,
  ROTATE_DEVICE_TOKEN_GENERIC_ERROR,
  UPDATE_DEVICE_FORBIDDEN_ERROR,
  UPDATE_DEVICE_GENERIC_ERROR,
  mapCreateDeviceError,
  mapRotateDeviceTokenError,
  mapUpdateDeviceError,
} from "./device-errors"
import { DEVICE_ID_INVALID_ERROR } from "./device-schema"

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

describe("mapCreateDeviceError", () => {
  it("maps a duplicate device conflict to the device id field", () => {
    expect(mapCreateDeviceError(problem(409))).toEqual({
      device_id: DUPLICATE_DEVICE_ID_ERROR,
    })
  })

  it("maps validation errors to their fields", () => {
    expect(
      mapCreateDeviceError(
        problem(422, [
          {
            field: "device_id",
            code: "string_too_long",
            message: "String should have at most 64 characters",
          },
          {
            field: "vehicle_id",
            code: "unknown_vehicle",
            message: "Vehicle does not exist.",
          },
          {
            field: "status",
            code: "literal_error",
            message: "Input should be 'active' or 'revoked'",
          },
          {
            field: "other",
            code: "extra_forbidden",
            message: "Unexpected field",
          },
        ]),
      ),
    ).toEqual({
      device_id: DEVICE_ID_INVALID_ERROR,
      vehicle_id: DEVICE_VEHICLE_NOT_FOUND_ERROR,
      status: INVALID_DEVICE_STATUS_ERROR,
      form: INVALID_DEVICE_FORM_ERROR,
    })
  })

  it("maps forbidden, empty validation and unexpected errors", () => {
    expect(mapCreateDeviceError(problem(403))).toEqual({
      form: REGISTER_DEVICE_FORBIDDEN_ERROR,
    })
    expect(mapCreateDeviceError(problem(422))).toEqual({
      form: INVALID_DEVICE_FORM_ERROR,
    })
    expect(mapCreateDeviceError(new Error("network"))).toEqual({
      form: REGISTER_DEVICE_GENERIC_ERROR,
    })
  })
})

describe("mapUpdateDeviceError", () => {
  it("maps missing devices to a form error with a list refresh", () => {
    expect(mapUpdateDeviceError(problem(404))).toEqual({
      form: DEVICE_NOT_FOUND_ERROR,
      refreshList: true,
    })
  })

  it("maps validation errors to their fields", () => {
    expect(
      mapUpdateDeviceError(
        problem(422, [
          {
            field: "vehicle_id",
            code: "unknown_vehicle",
            message: "Vehicle does not exist.",
          },
          {
            field: "status",
            code: "literal_error",
            message: "Input should be 'active' or 'revoked'",
          },
        ]),
      ),
    ).toEqual({
      vehicle_id: DEVICE_VEHICLE_NOT_FOUND_ERROR,
      status: INVALID_DEVICE_STATUS_ERROR,
    })
  })

  it("maps forbidden, empty validation and unexpected errors", () => {
    expect(mapUpdateDeviceError(problem(403))).toEqual({
      form: UPDATE_DEVICE_FORBIDDEN_ERROR,
    })
    expect(mapUpdateDeviceError(problem(422))).toEqual({
      form: INVALID_DEVICE_FORM_ERROR,
    })
    expect(mapUpdateDeviceError(new Error("network"))).toEqual({
      form: UPDATE_DEVICE_GENERIC_ERROR,
    })
  })
})

describe("mapRotateDeviceTokenError", () => {
  it("maps missing devices with a list refresh and forbidden errors", () => {
    expect(mapRotateDeviceTokenError(problem(404))).toEqual({
      form: DEVICE_NOT_FOUND_ERROR,
      refreshList: true,
    })
    expect(mapRotateDeviceTokenError(problem(403))).toEqual({
      form: ROTATE_DEVICE_TOKEN_FORBIDDEN_ERROR,
    })
  })

  it("maps validation and unexpected errors", () => {
    expect(mapRotateDeviceTokenError(problem(422))).toEqual({
      form: INVALID_DEVICE_FORM_ERROR,
    })
    expect(mapRotateDeviceTokenError(new Error("network"))).toEqual({
      form: ROTATE_DEVICE_TOKEN_GENERIC_ERROR,
    })
  })
})
