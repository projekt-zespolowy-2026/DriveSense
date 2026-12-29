import { describe, expect, it } from "vitest"

import { createUserSchema } from "./user-schema"

describe("createUserSchema", () => {
  it("accepts valid data and trims the email", () => {
    const parsed = createUserSchema.parse({
      email: "  new.user@example.com ",
      password: "a".repeat(12),
      role: "mechanic",
    })

    expect(parsed).toEqual({
      email: "new.user@example.com",
      password: "a".repeat(12),
      role: "mechanic",
    })
  })

  it("requires an email in a valid format", () => {
    const empty = createUserSchema.safeParse({
      email: "  ",
      password: "a".repeat(12),
      role: "driver",
    })
    expect(empty.success).toBe(false)
    if (!empty.success) {
      expect(empty.error.issues[0]?.message).toBe("Podaj adres e-mail.")
    }

    const invalid = createUserSchema.safeParse({
      email: "not-an-email",
      password: "a".repeat(12),
      role: "driver",
    })
    expect(invalid.success).toBe(false)
    if (!invalid.success) {
      expect(invalid.error.issues[0]?.message).toBe(
        "Nieprawidłowy adres e-mail.",
      )
    }
  })

  it("enforces password length limits without complexity rules", () => {
    const short = createUserSchema.safeParse({
      email: "user@example.com",
      password: "a".repeat(11),
      role: "driver",
    })
    expect(short.success).toBe(false)
    if (!short.success) {
      expect(short.error.issues[0]?.message).toBe(
        "Hasło musi mieć co najmniej 12 znaków.",
      )
    }

    const long = createUserSchema.safeParse({
      email: "user@example.com",
      password: "a".repeat(129),
      role: "driver",
    })
    expect(long.success).toBe(false)
    if (!long.success) {
      expect(long.error.issues[0]?.message).toBe(
        "Hasło może mieć maksymalnie 128 znaków.",
      )
    }

    expect(
      createUserSchema.safeParse({
        email: "user@example.com",
        password: "a".repeat(128),
        role: "admin",
      }).success,
    ).toBe(true)
  })

  it("accepts only the three contract roles", () => {
    for (const role of ["driver", "mechanic", "admin"]) {
      expect(
        createUserSchema.safeParse({
          email: "user@example.com",
          password: "a".repeat(12),
          role,
        }).success,
      ).toBe(true)
    }
    expect(
      createUserSchema.safeParse({
        email: "user@example.com",
        password: "a".repeat(12),
        role: "boss",
      }).success,
    ).toBe(false)
  })
})
