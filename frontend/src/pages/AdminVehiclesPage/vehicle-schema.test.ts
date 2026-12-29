import { describe, expect, it } from "vitest"

import {
  createVehicleSchema,
  editVehicleSchema,
  INVALID_VEHICLE_STATUS_ERROR,
  MAKE_REQUIRED_ERROR,
  MAX_VEHICLE_YEAR,
  MIN_VEHICLE_YEAR,
  MODEL_REQUIRED_ERROR,
  VIN_INVALID_ERROR,
  VIN_REQUIRED_ERROR,
  YEAR_INTEGER_ERROR,
  YEAR_RANGE_ERROR,
  YEAR_REQUIRED_ERROR,
} from "./vehicle-schema"

const validInput = {
  vin: "  wauzzz8v0ja123456 ",
  make: "  Skoda ",
  model: " Octavia ",
  year: "2021",
}

describe("createVehicleSchema", () => {
  it("accepts valid data and normalizes VIN and text fields", () => {
    const parsed = createVehicleSchema.parse(validInput)

    expect(parsed).toEqual({
      vin: "WAUZZZ8V0JA123456",
      make: "Skoda",
      model: "Octavia",
      year: "2021",
    })
  })

  it("accepts the year boundaries", () => {
    expect(
      createVehicleSchema.safeParse({
        ...validInput,
        year: String(MIN_VEHICLE_YEAR),
      }).success,
    ).toBe(true)
    expect(
      createVehicleSchema.safeParse({
        ...validInput,
        year: String(MAX_VEHICLE_YEAR),
      }).success,
    ).toBe(true)
  })

  it("requires a VIN of 17 allowed characters", () => {
    const empty = createVehicleSchema.safeParse({ ...validInput, vin: "  " })
    expect(empty.success).toBe(false)
    if (!empty.success) {
      expect(empty.error.issues[0]?.message).toBe(VIN_REQUIRED_ERROR)
    }

    for (const vin of ["SHORTVIN", "WAUZZZ8V0JA12345I", "WAUZZZ8V0JA12345O"]) {
      const invalid = createVehicleSchema.safeParse({ ...validInput, vin })
      expect(invalid.success).toBe(false)
      if (!invalid.success) {
        expect(invalid.error.issues[0]?.message).toBe(VIN_INVALID_ERROR)
      }
    }
  })

  it("requires non-empty make and model", () => {
    const missingMake = createVehicleSchema.safeParse({
      ...validInput,
      make: "  ",
    })
    expect(missingMake.success).toBe(false)
    if (!missingMake.success) {
      expect(missingMake.error.issues[0]?.message).toBe(MAKE_REQUIRED_ERROR)
    }

    const missingModel = createVehicleSchema.safeParse({
      ...validInput,
      model: "",
    })
    expect(missingModel.success).toBe(false)
    if (!missingModel.success) {
      expect(missingModel.error.issues[0]?.message).toBe(MODEL_REQUIRED_ERROR)
    }
  })

  it("validates editable vehicle details and status", () => {
    expect(
      editVehicleSchema.parse({
        make: " Skoda ",
        model: " Octavia ",
        year: " 2021 ",
        status: "inactive",
      }),
    ).toEqual({
      make: "Skoda",
      model: "Octavia",
      year: "2021",
      status: "inactive",
    })

    const invalidStatus = editVehicleSchema.safeParse({
      make: "Skoda",
      model: "Octavia",
      year: "2021",
      status: "broken",
    })
    expect(invalidStatus.success).toBe(false)
    if (!invalidStatus.success) {
      expect(invalidStatus.error.issues[0]?.message).toBe(
        INVALID_VEHICLE_STATUS_ERROR,
      )
    }
  })

  it("requires an integer year in the realistic range", () => {
    const empty = createVehicleSchema.safeParse({ ...validInput, year: "" })
    expect(empty.success).toBe(false)
    if (!empty.success) {
      expect(empty.error.issues[0]?.message).toBe(YEAR_REQUIRED_ERROR)
    }

    const nonInteger = createVehicleSchema.safeParse({
      ...validInput,
      year: "20x1",
    })
    expect(nonInteger.success).toBe(false)
    if (!nonInteger.success) {
      expect(nonInteger.error.issues[0]?.message).toBe(YEAR_INTEGER_ERROR)
    }

    for (const year of [MIN_VEHICLE_YEAR - 1, MAX_VEHICLE_YEAR + 1]) {
      const invalid = createVehicleSchema.safeParse({
        ...validInput,
        year: String(year),
      })
      expect(invalid.success).toBe(false)
      if (!invalid.success) {
        expect(invalid.error.issues[0]?.message).toBe(YEAR_RANGE_ERROR)
      }
    }
  })
})
