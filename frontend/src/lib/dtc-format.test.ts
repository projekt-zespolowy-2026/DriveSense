import { describe, expect, it } from "vitest"

import { DTC_SEVERITY_LABELS, DTC_SEVERITY_ORDER } from "./dtc-format"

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
})
