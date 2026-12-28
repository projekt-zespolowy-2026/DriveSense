import { describe, expect, it } from "vitest"

import type { Vehicle } from "@/api/generated/model"

import { formatTripVehicleLabel, formatVehicleLabel } from "./vehicle-format"

function makeVehicle(overrides: Partial<Vehicle> = {}): Vehicle {
  return {
    id: 7,
    vin: "WAUZZZ8V0JA123456",
    make: "Skoda",
    model: "Octavia",
    year: 2021,
    owner_id: 17,
    status: "active",
    ...overrides,
  }
}

describe("formatVehicleLabel", () => {
  it("joins make, model and VIN", () => {
    expect(formatVehicleLabel(makeVehicle())).toBe(
      "Skoda Octavia (WAUZZZ8V0JA123456)",
    )
  })

  it("falls back to name with id, VIN, or id", () => {
    expect(
      formatVehicleLabel(
        makeVehicle({ make: "Skoda", model: " ", vin: "" }),
      ),
    ).toBe("Skoda (#7)")
    expect(
      formatVehicleLabel(
        makeVehicle({ make: " ", model: "", vin: "WAUZZZ8V0JA123456" }),
      ),
    ).toBe("WAUZZZ8V0JA123456")
    expect(
      formatVehicleLabel(makeVehicle({ make: "", model: "", vin: "" })),
    ).toBe("Pojazd #7")
  })
})

describe("formatTripVehicleLabel", () => {
  it("uses the matched vehicle label", () => {
    expect(
      formatTripVehicleLabel(
        { vehicle_id: 7, vin: "OTHER" },
        [makeVehicle()],
      ),
    ).toBe("Skoda Octavia (WAUZZZ8V0JA123456)")
  })

  it("falls back to VIN, vehicle id, or a dash", () => {
    expect(formatTripVehicleLabel({ vehicle_id: 7, vin: "VIN123" }, [])).toBe(
      "VIN123",
    )
    expect(formatTripVehicleLabel({ vehicle_id: 7, vin: null }, [])).toBe(
      "Pojazd #7",
    )
    expect(formatTripVehicleLabel({ vehicle_id: null, vin: null }, [])).toBe(
      "—",
    )
  })
})
