import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { installMatchMediaMock } from "@/test/match-media"

import { THEME_STORAGE_KEY } from "./theme"
import { ThemeProvider } from "./ThemeProvider"
import { useTheme } from "./theme-context"

function ThemeProbe() {
  const { theme, toggleTheme } = useTheme()
  return (
    <button type="button" onClick={toggleTheme}>
      {theme}
    </button>
  )
}

function renderProbe() {
  return render(
    <ThemeProvider>
      <ThemeProbe />
    </ThemeProvider>,
  )
}

describe("ThemeProvider", () => {
  it("restores a stored theme on mount", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark")

    renderProbe()

    expect(screen.getByRole("button")).toHaveTextContent("dark")
    expect(document.documentElement).toHaveClass("dark")
    expect(document.documentElement.style.colorScheme).toBe("dark")
  })

  it("follows the system theme until the user chooses one", async () => {
    const media = installMatchMediaMock({ systemDark: true })
    const user = userEvent.setup()

    renderProbe()

    expect(document.documentElement).toHaveClass("dark")
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull()
    expect(media.listenerCount()).toBe(1)

    act(() => {
      media.setSystemDark(false)
    })
    expect(document.documentElement).not.toHaveClass("dark")
    expect(screen.getByRole("button")).toHaveTextContent("light")

    await user.click(screen.getByRole("button"))
    expect(document.documentElement).toHaveClass("dark")
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark")
    expect(media.listenerCount()).toBe(0)

    act(() => {
      media.setSystemDark(false)
    })
    expect(document.documentElement).toHaveClass("dark")
    expect(screen.getByRole("button")).toHaveTextContent("dark")
  })

  it("persists explicit theme changes", async () => {
    const user = userEvent.setup()
    renderProbe()

    await user.click(screen.getByRole("button"))
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark")
    expect(document.documentElement).toHaveClass("dark")

    await user.click(screen.getByRole("button"))
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light")
    expect(document.documentElement).not.toHaveClass("dark")
  })

  it("falls back to the system theme for corrupt stored values", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "sepia")
    installMatchMediaMock({ systemDark: true })

    renderProbe()

    expect(screen.getByRole("button")).toHaveTextContent("dark")
    expect(document.documentElement).toHaveClass("dark")
  })

  it("still works when storage access throws", async () => {
    installMatchMediaMock({ systemDark: true })
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage disabled")
    })
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage disabled")
    })
    const user = userEvent.setup()

    renderProbe()
    expect(document.documentElement).toHaveClass("dark")

    await user.click(screen.getByRole("button"))
    expect(document.documentElement).not.toHaveClass("dark")
    expect(screen.getByRole("button")).toHaveTextContent("light")
  })
})
