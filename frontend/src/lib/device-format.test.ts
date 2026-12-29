import { describe, expect, it } from "vitest"

import type { Vehicle } from "@/api/generated/model"

import {
  formatDeviceLastSeen,
  formatDeviceVehicle,
} from "./device-format"

const vehicles: Vehicle[] = [
  {
    id: 7,
    vin: "WAUZZZ8V0JA123456",
    make: "Skoda",
    model: "Octavia",
    year: 2021,
    owner_id: 17,
    status: "active",
  },
]

describe("formatDeviceVehicle", () => {
  it("returns the matched vehicle label", () => {
    expect(formatDeviceVehicle(7, vehicles)).toBe(
      "Skoda Octavia (WAUZZZ8V0JA123456)",
    )
  })

  it("falls back to the vehicle id or unassigned", () => {
    expect(formatDeviceVehicle(99, vehicles)).toBe("Pojazd #99")
    expect(formatDeviceVehicle(7)).toBe("Pojazd #7")
    expect(formatDeviceVehicle(null, vehicles)).toBe("Nieprzypisany")
  })
})

describe("formatDeviceLastSeen", () => {
  it("formats a timestamp and labels a missing one", () => {
    expect(formatDeviceLastSeen("2026-11-01T11:06:41Z")).not.toBe("—")
    expect(formatDeviceLastSeen(null)).toBe("Brak połączenia")
  })
})
