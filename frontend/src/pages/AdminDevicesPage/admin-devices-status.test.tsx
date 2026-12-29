import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type { Device, DeviceList } from "@/api/generated/model"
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

describe("AdminDevicesPage status", () => {
  it("revokes a device after confirmation and updates its row", async () => {
    const user = userEvent.setup()
    let patchCalls = 0
    let receivedBody: unknown
    const devices = [{ ...testDevice }]
    server.use(
      http.get(apiUrl("/devices"), () => devicesBody(devices)),
      http.patch(
        apiUrl(`/devices/${testDevice.id}`),
        async ({ request }) => {
          patchCalls += 1
          receivedBody = await request.json()
          const updated: Device = { ...testDevice, status: "revoked" }
          devices[0] = updated
          return HttpResponse.json(updated)
        },
      ),
    )
    renderPage()

    expect(
      await screen.findByRole("button", {
        name: `Odwołaj urządzenie ${testDevice.device_id}`,
      }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("button", {
        name: `Przywróć urządzenie ${testDevice.device_id}`,
      }),
    ).not.toBeInTheDocument()

    await user.click(
      screen.getByRole("button", {
        name: `Odwołaj urządzenie ${testDevice.device_id}`,
      }),
    )
    let dialog = await screen.findByRole("dialog", {
      name: "Odwołać urządzenie?",
    })
    expect(dialog).toHaveTextContent("będzie odrzucany (403)")
    await user.click(within(dialog).getByRole("button", { name: "Anuluj" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(patchCalls).toBe(0)

    await user.click(
      screen.getByRole("button", {
        name: `Odwołaj urządzenie ${testDevice.device_id}`,
      }),
    )
    dialog = await screen.findByRole("dialog", {
      name: "Odwołać urządzenie?",
    })
    await user.click(
      within(dialog).getByRole("button", { name: "Odwołaj urządzenie" }),
    )

    expect(await screen.findByText("Urządzenie odwołane")).toBeInTheDocument()
    expect(receivedBody).toEqual({ status: "revoked" })
    const row = screen.getByText(testDevice.device_id).closest("tr")
    await waitFor(() => {
      expect(row).toHaveTextContent("Odwołane")
    })
    expect(
      screen.getByRole("button", {
        name: `Przywróć urządzenie ${testDevice.device_id}`,
      }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("button", {
        name: `Odwołaj urządzenie ${testDevice.device_id}`,
      }),
    ).not.toBeInTheDocument()
  })

  it("reactivates a revoked device with a warning about the old token", async () => {
    const user = userEvent.setup()
    let receivedBody: unknown
    const devices: Device[] = [{ ...testDevice, status: "revoked" }]
    server.use(
      http.get(apiUrl("/devices"), () => devicesBody(devices)),
      http.patch(
        apiUrl(`/devices/${testDevice.id}`),
        async ({ request }) => {
          receivedBody = await request.json()
          const updated: Device = { ...testDevice, status: "active" }
          devices[0] = updated
          return HttpResponse.json(updated)
        },
      ),
    )
    renderPage()

    await user.click(
      await screen.findByRole("button", {
        name: `Przywróć urządzenie ${testDevice.device_id}`,
      }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Przywrócić urządzenie?",
    })
    expect(dialog).toHaveTextContent("Stary token znów zadziała")
    expect(dialog).toHaveTextContent(
      "Jeśli token został ujawniony, najpierw wygeneruj nowy token.",
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Przywróć urządzenie" }),
    )

    expect(
      await screen.findByText("Urządzenie przywrócone"),
    ).toBeInTheDocument()
    expect(receivedBody).toEqual({ status: "active" })
    const row = screen.getByText(testDevice.device_id).closest("tr")
    await waitFor(() => {
      expect(row).toHaveTextContent("Aktywne")
    })
    expect(
      screen.getByRole("button", {
        name: `Odwołaj urządzenie ${testDevice.device_id}`,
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
      http.patch(apiUrl(`/devices/${testDevice.id}`), () =>
        problemResponse(404),
      ),
    )
    renderPage()

    await user.click(
      await screen.findByRole("button", {
        name: `Odwołaj urządzenie ${testDevice.device_id}`,
      }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Odwołać urządzenie?",
    })
    await user.click(
      within(dialog).getByRole("button", { name: "Odwołaj urządzenie" }),
    )

    expect(
      await within(dialog).findByText(DEVICE_NOT_FOUND_ERROR),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(listCalls).toBe(2)
    })
  })
})
