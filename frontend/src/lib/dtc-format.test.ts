import { describe, expect, it } from "vitest"

import {
  DTC_CATALOG_PAGE_SIZE,
  DTC_SEVERITIES,
  DTC_SEVERITY_LABELS,
  DTC_SEVERITY_ORDER,
  parseDtcSeverity,
} from "./dtc-format"

describe("DTC severity formatting", () => {
  it("maps every severity to a Polish label", () => {
    expect(DTC_SEVERITY_LABELS).toEqual({
      critical: "Krytyczny",
      moderate: "Umiarkowany",
      info: "Informacyjny",
    })
  })

  it("orders severities from most to least severe", () => {
    expect(DTC_SEVERITY_ORDER.critical).toBeLessThan(
      DTC_SEVERITY_ORDER.moderate,
    )
    expect(DTC_SEVERITY_ORDER.moderate).toBeLessThan(DTC_SEVERITY_ORDER.info)
  })

  it("parses only supported severity query values", () => {
    expect(DTC_SEVERITIES).toEqual(["critical", "moderate", "info"])
    expect(parseDtcSeverity("critical")).toBe("critical")
    expect(parseDtcSeverity("moderate")).toBe("moderate")
    expect(parseDtcSeverity("info")).toBe("info")
    expect(parseDtcSeverity("unknown")).toBeUndefined()
    expect(parseDtcSeverity(null)).toBeUndefined()
  })

  it("uses a small page size for the catalog", () => {
    expect(DTC_CATALOG_PAGE_SIZE).toBe(5)
  })
})
