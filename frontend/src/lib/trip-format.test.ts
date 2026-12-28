import { describe, expect, it } from "vitest"

import {
  DRIVER_RECENT_TRIPS_LIMIT,
  formatDateTime,
  formatDuration,
  getDtcDetailsPath,
  getMechanicImportPath,
  getRoleTripsPath,
  getTripDetailsPath,
  getVehicleTripsPath,
  MECHANIC_RECENT_TRIPS_LIMIT,
  TELEMETRY_MAX_POINTS,
  TRIP_SOURCE_LABELS,
  TRIPS_PAGE_SIZE,
} from "./trip-format"

describe("trip constants", () => {
  it("exposes the shared limits", () => {
    expect(TELEMETRY_MAX_POINTS).toBe(300)
    expect(TRIPS_PAGE_SIZE).toBe(20)
    expect(DRIVER_RECENT_TRIPS_LIMIT).toBe(5)
    expect(MECHANIC_RECENT_TRIPS_LIMIT).toBe(5)
  })
})

describe("TRIP_SOURCE_LABELS", () => {
  it("maps every trip source to a Polish label", () => {
    expect(TRIP_SOURCE_LABELS).toEqual({
      device: "Urządzenie",
      import_json: "Import JSON",
      import_csv: "Import CSV",
    })
  })
})

describe("path builders", () => {
  it("builds role-scoped trips paths", () => {
    expect(getRoleTripsPath("driver")).toBe("/driver/trips")
    expect(getRoleTripsPath("mechanic")).toBe("/mechanic/trips")
  })

  it("builds role-scoped trip details paths", () => {
    expect(getTripDetailsPath("driver", 42)).toBe("/driver/trips/42")
    expect(getTripDetailsPath("mechanic", 7)).toBe("/mechanic/trips/7")
  })

  it("builds the filtered vehicle trips path", () => {
    expect(getVehicleTripsPath("driver", 7)).toBe(
      "/driver/trips?vehicle_id=7",
    )
    expect(getVehicleTripsPath("mechanic", 12)).toBe(
      "/mechanic/trips?vehicle_id=12",
    )
  })

  it("builds role-scoped DTC details paths with encoded codes", () => {
    expect(getDtcDetailsPath("driver", "P0301")).toBe("/driver/dtc/P0301")
    expect(getDtcDetailsPath("mechanic", "P0301")).toBe(
      "/mechanic/dtc/P0301",
    )
    expect(getDtcDetailsPath("driver", "P 0301/01")).toBe(
      "/driver/dtc/P%200301%2F01",
    )
    expect(getDtcDetailsPath("mechanic", "ĄĆĘ?&=")).toBe(
      "/mechanic/dtc/%C4%84%C4%86%C4%98%3F%26%3D",
    )
  })

  it("builds the mechanic importer path", () => {
    expect(getMechanicImportPath()).toBe("/mechanic/import")
  })
})

describe("formatDuration", () => {
  it("formats zero and sub-minute durations in seconds", () => {
    expect(
      formatDuration("2025-01-15T10:00:00", "2025-01-15T10:00:00"),
    ).toBe("0 s")
    expect(
      formatDuration("2025-01-15T10:00:00", "2025-01-15T10:00:59"),
    ).toBe("59 s")
  })

  it("formats durations in minutes and hours", () => {
    expect(
      formatDuration("2025-01-15T10:00:00", "2025-01-15T10:01:00"),
    ).toBe("1 min")
    expect(
      formatDuration("2025-01-15T10:00:00", "2025-01-15T10:05:30"),
    ).toBe("5 min 30 s")
    expect(
      formatDuration("2025-01-15T10:00:00", "2025-01-15T12:00:00"),
    ).toBe("2 godz.")
    expect(
      formatDuration("2025-01-15T10:00:00", "2025-01-15T12:15:00"),
    ).toBe("2 godz. 15 min")
  })

  it("formats long durations in days", () => {
    expect(
      formatDuration("2025-01-15T10:00:00", "2025-01-16T12:00:00"),
    ).toBe("1 dzień 2 godz.")
    expect(
      formatDuration("2025-01-15T10:00:00", "2025-01-18T10:00:00"),
    ).toBe("3 dni")
    expect(
      formatDuration("2025-01-15T10:00:00", "2025-01-17T14:30:00"),
    ).toBe("2 dni 4 godz.")
  })

  it("handles negative and invalid ranges gracefully", () => {
    expect(
      formatDuration("2025-01-15T12:00:00", "2025-01-15T10:00:00"),
    ).toBe("0 s")
    expect(formatDuration("not-a-date", "2025-01-15T10:00:00")).toBe("—")
    expect(formatDuration("2025-01-15T10:00:00", "not-a-date")).toBe("—")
  })
})

describe("formatDateTime", () => {
  it("formats a local timestamp in Polish with date and time", () => {
    expect(formatDateTime("2025-01-15T14:30:00")).toMatch(
      /^15\s+sty\s+2025,\s+14:30$/,
    )
  })

  it("keeps single-digit days and padded times", () => {
    expect(formatDateTime("2025-03-05T09:05:00")).toMatch(
      /^5\s+mar\s+2025,\s+09:05$/,
    )
  })

  it("returns a placeholder for an invalid date", () => {
    expect(formatDateTime("not-a-date")).toBe("—")
  })
})
