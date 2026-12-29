import { describe, expect, it } from "vitest"

import { USER_STATUS_LABELS, USERS_PAGE_SIZE } from "./user-format"

describe("user-format", () => {
  it("uses a 20-user page size", () => {
    expect(USERS_PAGE_SIZE).toBe(20)
  })

  it("labels user statuses in Polish, distinct from vehicle statuses", () => {
    expect(USER_STATUS_LABELS).toEqual({
      active: "Aktywny",
      disabled: "Wyłączony",
    })
  })
})
