import { describe, expect, it } from "vitest"

import type { User, Vehicle } from "@/api/generated/model"

import {
  formatTripVehicleLabel,
  formatVehicleLabel,
  formatVehicleOwner,
} from "./vehicle-format"

const users: User[] = [
  {
    id: 17,
    email: "jan.kowalski@example.com",
    role: "driver",
    status: "active",
    created_at: "2026-11-01T09:00:00Z",
  },
]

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

describe("formatVehicleOwner", () => {
  it("returns the owner email when found", () => {
    expect(formatVehicleOwner(17, users)).toBe("jan.kowalski@example.com")
  })

  it("falls back to the id, or unassigned when null", () => {
    expect(formatVehicleOwner(99, users)).toBe("Użytkownik #99")
    expect(formatVehicleOwner(17)).toBe("Użytkownik #17")
    expect(formatVehicleOwner(null, users)).toBe("Nieprzypisany")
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
