import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type {
  Device,
  DeviceList,
  DeviceWithToken,
} from "@/api/generated/model"
import {
  problemResponse,
  TEST_API_BASE_URL,
  testDevice,
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import { AdminDevicesPage } from "./admin-devices-page"
import { DEVICE_NOT_FOUND_ERROR } from "./device-errors"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`
const NEW_TOKEN = "NEWt0k3nQ2xLwR8pZ0aN5cYhJ7dFbU1eGsVo4iXrW6tAE"

function renderPage() {
  return renderWithRouter(
    [{ path: "/admin/devices", element: <AdminDevicesPage /> }],
    { initialEntries: ["/admin/devices"] },
  )
}

function devicesBody(devices: Device[]) {
  return HttpResponse.json({
    items: devices,
    total: devices.length,
    limit: 20,
    offset: 0,
  } satisfies DeviceList)
}

describe("AdminDevicesPage rotate token", () => {
  it("confirms rotation, shows the new token once and allows closing", async () => {
    const user = userEvent.setup()
    let rotateCalls = 0
    server.use(
      http.get(apiUrl("/devices"), () => devicesBody([testDevice])),
      http.post(apiUrl(`/devices/${testDevice.id}/token`), () => {
        rotateCalls += 1
        return HttpResponse.json({
          ...testDevice,
          token: NEW_TOKEN,
        } satisfies DeviceWithToken)
      }),
    )
    renderPage()

    const rotateButton = await screen.findByRole("button", {
      name: `Nowy token urządzenia ${testDevice.device_id}`,
    })
    await user.click(rotateButton)
    let dialog = await screen.findByRole("dialog", {
      name: "Wygenerować nowy token?",
    })
    expect(dialog).toHaveTextContent("Stary token natychmiast przestanie działać.")
    await user.click(within(dialog).getByRole("button", { name: "Anuluj" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(rotateCalls).toBe(0)

    await user.click(rotateButton)
    dialog = await screen.findByRole("dialog", {
      name: "Wygenerować nowy token?",
    })
    await user.click(
      within(dialog).getByRole("button", { name: "Wygeneruj nowy token" }),
    )

    expect(
      await screen.findByText("Nowy token wygenerowany"),
    ).toBeInTheDocument()
    expect(rotateCalls).toBe(1)
    const tokenDialog = await screen.findByRole("dialog", {
      name: "Token urządzenia",
    })
    expect(within(tokenDialog).getByLabelText("Token")).toHaveValue(NEW_TOKEN)
    expect(within(tokenDialog).getByText("Token widoczny tylko teraz")).toBeInTheDocument()
    expect(
      screen.queryByRole("dialog", { name: "Wygenerować nowy token?" }),
    ).not.toBeInTheDocument()

    await user.click(
      within(tokenDialog).getByRole("button", {
        name: "Zamknij, zapisałem token",
      }),
    )
    expect(screen.queryByLabelText("Token")).not.toBeInTheDocument()
  })

  it("offers rotation also for a revoked device", async () => {
    server.use(
      http.get(apiUrl("/devices"), () =>
        devicesBody([{ ...testDevice, status: "revoked" }]),
      ),
    )
    renderPage()

    expect(
      await screen.findByRole("button", {
        name: `Nowy token urządzenia ${testDevice.device_id}`,
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", {
        name: `Przywróć urządzenie ${testDevice.device_id}`,
      }),
    ).toBeInTheDocument()
  })

  it("shows an error on 404 and refreshes the list", async () => {
    const user = userEvent.setup()
    let listCalls = 0
    server.use(
      http.get(apiUrl("/devices"), () => {
        listCalls += 1
        return devicesBody([testDevice])
      }),
      http.post(apiUrl(`/devices/${testDevice.id}/token`), () =>
        problemResponse(404),
      ),
    )
    renderPage()

    await user.click(
      await screen.findByRole("button", {
        name: `Nowy token urządzenia ${testDevice.device_id}`,
      }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Wygenerować nowy token?",
    })
    await user.click(
      within(dialog).getByRole("button", { name: "Wygeneruj nowy token" }),
    )

    expect(
      await within(dialog).findByText(DEVICE_NOT_FOUND_ERROR),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("dialog", { name: "Token urządzenia" }),
    ).not.toBeInTheDocument()
    await waitFor(() => {
      expect(listCalls).toBe(2)
    })
  })
})
