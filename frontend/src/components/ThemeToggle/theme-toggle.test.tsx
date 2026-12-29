import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { THEME_STORAGE_KEY } from "@/theme/theme"
import { installMatchMediaMock } from "@/test/match-media"
import { renderWithProviders } from "@/test/render"

import { ThemeToggle } from "./theme-toggle"

function getCutCircle(button: HTMLElement): Element | null {
  return button.querySelector('circle[fill="#000"]')
}

describe("ThemeToggle", () => {
  it("renders an icon-only button with an accessible Polish label and toggles the theme", async () => {
    installMatchMediaMock({ reducedMotion: true })
    const user = userEvent.setup()
    const { container } = renderWithProviders(<ThemeToggle />)

    const button = screen.getByRole("button", {
      name: "Przełącz na motyw ciemny",
    })
    expect(button).toHaveTextContent("")
    expect(button).toHaveAttribute("data-theme", "light")
    expect(getCutCircle(button)).toHaveAttribute("cx", "82.00")
    expect(container.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    )

    await user.click(button)

    const darkButton = screen.getByRole("button", {
      name: "Przełącz na motyw jasny",
    })
    expect(darkButton).toBe(button)
    expect(darkButton).toHaveTextContent("")
    expect(darkButton).toHaveAttribute("data-theme", "dark")
    expect(document.documentElement).toHaveClass("dark")
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark")
    expect(getCutCircle(darkButton)).toHaveAttribute("cx", "58.50")
    expect(getCutCircle(darkButton)).toHaveAttribute("cy", "44.00")
    expect(
      darkButton.querySelector('g[stroke-linecap="round"]'),
    ).toHaveStyle({ display: "none" })

    await user.click(darkButton)

    const lightButton = screen.getByRole("button", {
      name: "Przełącz na motyw ciemny",
    })
    expect(document.documentElement).not.toHaveClass("dark")
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light")
    expect(getCutCircle(lightButton)).toHaveAttribute("cx", "82.00")
  })

  it("animates the icon to the moon when reduced motion is not requested", async () => {
    installMatchMediaMock({ reducedMotion: false })
    const user = userEvent.setup()
    renderWithProviders(<ThemeToggle />)

    const button = screen.getByRole("button", {
      name: "Przełącz na motyw ciemny",
    })
    await user.click(button)

    await waitFor(
      () => {
        expect(getCutCircle(button)).toHaveAttribute("cx", "58.50")
      },
      { timeout: 1500 },
    )
  })
})
