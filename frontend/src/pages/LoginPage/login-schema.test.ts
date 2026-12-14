import { describe, expect, it } from "vitest"

import { loginSchema } from "./login-schema"

describe("loginSchema", () => {
  it("accepts valid credentials, trims the email and allows short passwords", () => {
    const result = loginSchema.safeParse({
      email: "  jan.kowalski@example.com  ",
      password: "abc",
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual({
        email: "jan.kowalski@example.com",
        password: "abc",
      })
    }
  })

  it("requires an email and reports an invalid format", () => {
    const missing = loginSchema.safeParse({ email: "", password: "secret" })
    expect(missing.success).toBe(false)
    if (!missing.success) {
      expect(missing.error.issues[0]?.path).toEqual(["email"])
      expect(missing.error.issues[0]?.message).toBe("Podaj adres e-mail.")
    }

    const whitespace = loginSchema.safeParse({
      email: "   ",
      password: "secret",
    })
    expect(whitespace.success).toBe(false)

    const invalid = loginSchema.safeParse({
      email: "not-an-email",
      password: "secret",
    })
    expect(invalid.success).toBe(false)
    if (!invalid.success) {
      expect(invalid.error.issues[0]?.path).toEqual(["email"])
      expect(invalid.error.issues[0]?.message).toBe(
        "Nieprawidłowy adres e-mail.",
      )
    }
  })

  it("requires a password", () => {
    const result = loginSchema.safeParse({
      email: "jan.kowalski@example.com",
      password: "",
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["password"])
      expect(result.error.issues[0]?.message).toBe("Podaj hasło.")
    }
  })

  it("rejects passwords longer than 128 characters but accepts 128", () => {
    const tooLong = loginSchema.safeParse({
      email: "jan.kowalski@example.com",
      password: "x".repeat(129),
    })
    expect(tooLong.success).toBe(false)
    if (!tooLong.success) {
      expect(tooLong.error.issues[0]?.path).toEqual(["password"])
      expect(tooLong.error.issues[0]?.message).toBe(
        "Hasło może mieć maksymalnie 128 znaków.",
      )
    }

    const boundary = loginSchema.safeParse({
      email: "jan.kowalski@example.com",
      password: "x".repeat(128),
    })
    expect(boundary.success).toBe(true)
  })
})
