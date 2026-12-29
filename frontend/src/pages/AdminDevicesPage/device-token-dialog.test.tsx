import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { renderWithProviders } from "@/test/render"

import {
  DeviceTokenDialog,
  TOKEN_COPY_ERROR,
} from "./device-token-dialog"

const TOKEN = "kT3v9mQ2xLwR8pZ0aN5cYhJ7dFbU1eGsVo4iXrW6tAE"

function installClipboard(writeText: (value: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  })
}

afterEach(() => {
  Reflect.deleteProperty(navigator, "clipboard")
  vi.restoreAllMocks()
})

describe("DeviceTokenDialog", () => {
  it("shows the token once with a warning and closes only via the explicit button", async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderWithProviders(
      <DeviceTokenDialog
        deviceId="ESP32"
        token={TOKEN}
        onClose={onClose}
      />,
    )

    const dialog = await screen.findByRole("dialog", {
      name: "Token urządzenia",
    })
    expect(dialog).toHaveTextContent("ESP32")
    expect(dialog).toHaveTextContent("Token widoczny tylko teraz")
    expect(dialog).toHaveTextContent(
      "Po zamknięciu tego okna nie da się ponownie odczytać tokenu.",
    )
    const input = screen.getByLabelText("Token")
    expect(input).toHaveValue(TOKEN)
    expect(input).toHaveAttribute("readonly")
    expect(screen.queryByRole("button", { name: /zamknij okno/i })).toBeNull()

    await user.keyboard("{Escape}")
    expect(screen.getByRole("dialog", { name: "Token urządzenia" })).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()

    await user.click(
      screen.getByRole("button", { name: "Zamknij, zapisałem token" }),
    )
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("copies the token to the clipboard and confirms", async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async () => {})
    installClipboard(writeText)
    renderWithProviders(
      <DeviceTokenDialog deviceId="ESP32" token={TOKEN} onClose={() => {}} />,
    )

    await user.click(await screen.findByRole("button", { name: "Kopiuj token" }))

    expect(writeText).toHaveBeenCalledWith(TOKEN)
    expect(
      await screen.findByText("Token skopiowany do schowka."),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Skopiowano" }),
    ).toBeInTheDocument()
  })

  it("shows a manual copy hint when clipboard access fails", async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async () => {
      throw new Error("denied")
    })
    installClipboard(writeText)
    renderWithProviders(
      <DeviceTokenDialog deviceId="ESP32" token={TOKEN} onClose={() => {}} />,
    )

    await user.click(await screen.findByRole("button", { name: "Kopiuj token" }))

    expect(await screen.findByText(TOKEN_COPY_ERROR)).toBeInTheDocument()
    expect(
      screen.queryByText("Token skopiowany do schowka."),
    ).not.toBeInTheDocument()
  })

  it("shows the manual copy hint when the clipboard API is unavailable", async () => {
    const user = userEvent.setup()
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: undefined,
    })
    renderWithProviders(
      <DeviceTokenDialog deviceId="ESP32" token={TOKEN} onClose={() => {}} />,
    )

    await user.click(await screen.findByRole("button", { name: "Kopiuj token" }))

    expect(await screen.findByText(TOKEN_COPY_ERROR)).toBeInTheDocument()
  })
})
