import { describe, expect, it, vi } from "vitest"

import { installMatchMediaMock } from "@/test/match-media"

import {
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  getSystemTheme,
  isTheme,
  prefersReducedMotion,
  readStoredTheme,
  subscribeToSystemTheme,
  writeStoredTheme,
} from "./theme"

describe("theme helpers", () => {
  it("validates theme values", () => {
    expect(isTheme("light")).toBe(true)
    expect(isTheme("dark")).toBe(true)
    expect(isTheme("system")).toBe(false)
    expect(isTheme(null)).toBe(false)
  })

  it("reads and writes a stored theme safely", () => {
    expect(readStoredTheme()).toBeNull()

    expect(writeStoredTheme("dark")).toBe(true)
    expect(readStoredTheme()).toBe("dark")

    localStorage.setItem(THEME_STORAGE_KEY, "sepia")
    expect(readStoredTheme()).toBeNull()
  })

  it("returns null when reading storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage disabled")
    })

    expect(readStoredTheme()).toBeNull()
  })

  it("returns false when writing storage throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage disabled")
    })

    expect(writeStoredTheme("dark")).toBe(false)
  })

  it("resolves and subscribes to the system colour scheme", () => {
    const media = installMatchMediaMock({ systemDark: true })

    expect(getSystemTheme()).toBe("dark")

    const onChange = vi.fn()
    const unsubscribe = subscribeToSystemTheme(onChange)
    media.setSystemDark(false)
    expect(onChange).toHaveBeenCalledWith("light")
    expect(media.listenerCount()).toBe(1)

    unsubscribe()
    expect(media.listenerCount()).toBe(0)
  })

  it("falls back to light when matchMedia is unavailable", () => {
    vi.stubGlobal("matchMedia", undefined)

    expect(getSystemTheme()).toBe("light")
    expect(prefersReducedMotion()).toBe(false)
    const unsubscribe = subscribeToSystemTheme(vi.fn())
    expect(() => unsubscribe()).not.toThrow()
  })

  it("detects the reduced motion preference", () => {
    installMatchMediaMock({ reducedMotion: true })
    expect(prefersReducedMotion()).toBe(true)
  })

  it("applies the theme class and color scheme to the document", () => {
    applyThemeToDocument("dark")
    expect(document.documentElement).toHaveClass("dark")
    expect(document.documentElement.style.colorScheme).toBe("dark")

    applyThemeToDocument("light")
    expect(document.documentElement).not.toHaveClass("dark")
    expect(document.documentElement.style.colorScheme).toBe("light")
  })
})
