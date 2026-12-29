import { describe, expect, it } from "vitest"

import {
  DEVICE_ID_MAX_LENGTH,
  DEVICE_ID_REQUIRED_ERROR,
  DEVICE_ID_TOO_LONG_ERROR,
  registerDeviceSchema,
} from "./device-schema"

describe("registerDeviceSchema", () => {
  it("accepts and trims a valid device id", () => {
    expect(
      registerDeviceSchema.parse({ device_id: "  ESP32-01  " }),
    ).toEqual({ device_id: "ESP32-01" })
  })

  it("accepts the maximum length", () => {
    const id = "a".repeat(DEVICE_ID_MAX_LENGTH)
    expect(registerDeviceSchema.safeParse({ device_id: id }).success).toBe(
      true,
    )
  })

  it("rejects empty and too long ids", () => {
    const empty = registerDeviceSchema.safeParse({ device_id: "  " })
    expect(empty.success).toBe(false)
    if (!empty.success) {
      expect(empty.error.issues[0]?.message).toBe(DEVICE_ID_REQUIRED_ERROR)
    }

    const tooLong = registerDeviceSchema.safeParse({
      device_id: "a".repeat(DEVICE_ID_MAX_LENGTH + 1),
    })
    expect(tooLong.success).toBe(false)
    if (!tooLong.success) {
      expect(tooLong.error.issues[0]?.message).toBe(DEVICE_ID_TOO_LONG_ERROR)
    }
  })
})
