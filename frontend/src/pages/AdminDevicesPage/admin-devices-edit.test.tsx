import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type {
  Device,
  DeviceList,
  Vehicle,
  VehicleList,
} from "@/api/generated/model"
import {
  problemResponse,
  TEST_API_BASE_URL,
  testDevice,
  testVehicle,
  validationResponse,
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import { AdminDevicesPage } from "./admin-devices-page"
import {
  DEVICE_NOT_FOUND_ERROR,
  DEVICE_VEHICLE_NOT_FOUND_ERROR,
} from "./device-errors"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

const secondVehicle: Vehicle = {
  ...testVehicle,
  id: 8,
  vin: "WVGZZZ1TZ6W121203",
  make: "Ford",
  model: "Focus",
  status: "inactive",
}

const vehicles = [testVehicle, secondVehicle]

function renderPage() {
  return renderWithRouter(
    [{ path: "/admin/devices", element: <AdminDevicesPage /> }],
    { initialEntries: ["/admin/devices"] },
  )
}

function mockVehicles() {
  server.use(
    http.get(apiUrl("/vehicles"), () =>
      HttpResponse.json({
        items: vehicles,
        total: vehicles.length,
        limit: 200,
        offset: 0,
      } satisfies VehicleList),
    ),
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

async function openEditDialog() {
  await userEvent.click(
    await screen.findByRole("button", {
      name: `Edytuj urządzenie ${testDevice.device_id}`,
    }),
  )
  return screen.findByRole("dialog", { name: "Edytuj urządzenie" })
}

describe("AdminDevicesPage edit", () => {
  it("prefills the vehicle, keeps the device id read-only and disables saving without changes", async () => {
    mockVehicles()
    server.use(
      http.get(apiUrl("/devices"), () => devicesBody([testDevice])),
    )
    renderPage()
    const dialog = await openEditDialog()

    expect(
      within(dialog).getByLabelText("Identyfikator urządzenia"),
    ).toHaveValue(testDevice.device_id)
    expect(
      within(dialog).getByLabelText("Identyfikator urządzenia"),
    ).toHaveAttribute("readonly")
    await waitFor(() => {
      expect(within(dialog).getByLabelText("Pojazd")).toHaveValue(
        String(testVehicle.id),
      )
      expect(
        within(dialog).getByRole("option", { name: /Ford Focus/ }),
      ).toBeInTheDocument()
    })
    expect(within(dialog).getByRole("button", { name: "Zapisz" })).toBeDisabled()

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Anuluj" }),
    )
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Edytuj urządzenie" }),
      ).not.toBeInTheDocument()
    })
  })

  it("assigns another vehicle and refreshes the list", async () => {
    const user = userEvent.setup()
    mockVehicles()
    let receivedBody: unknown
    const devices = [{ ...testDevice }]
    server.use(
      http.get(apiUrl("/devices"), () => devicesBody(devices)),
      http.patch(
        apiUrl(`/devices/${testDevice.id}`),
        async ({ request }) => {
          receivedBody = await request.json()
          const updated: Device = {
            ...testDevice,
            vehicle_id: secondVehicle.id,
          }
          devices[0] = updated
          return HttpResponse.json(updated)
        },
      ),
    )
    renderPage()
    const dialog = await openEditDialog()

    await waitFor(() => {
      expect(
        within(dialog).getByRole("option", { name: /Ford Focus/ }),
      ).toBeInTheDocument()
    })
    await user.selectOptions(
      within(dialog).getByLabelText("Pojazd"),
      String(secondVehicle.id),
    )
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(await screen.findByText("Urządzenie zaktualizowane")).toBeInTheDocument()
    expect(receivedBody).toEqual({ vehicle_id: secondVehicle.id })
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Edytuj urządzenie" }),
      ).not.toBeInTheDocument()
    })
    const row = screen.getByText(testDevice.device_id).closest("tr")
    expect(row).toHaveTextContent("Ford Focus (WVGZZZ1TZ6W121203)")
  })

  it("clears the vehicle assignment by sending null", async () => {
    const user = userEvent.setup()
    mockVehicles()
    let receivedBody: unknown
    const devices = [{ ...testDevice }]
    server.use(
      http.get(apiUrl("/devices"), () => devicesBody(devices)),
      http.patch(
        apiUrl(`/devices/${testDevice.id}`),
        async ({ request }) => {
          receivedBody = await request.json()
          const updated: Device = { ...testDevice, vehicle_id: null }
          devices[0] = updated
          return HttpResponse.json(updated)
        },
      ),
    )
    renderPage()
    const dialog = await openEditDialog()

    await waitFor(() => {
      expect(within(dialog).getByLabelText("Pojazd")).toHaveValue(
        String(testVehicle.id),
      )
    })
    await user.selectOptions(within(dialog).getByLabelText("Pojazd"), "")
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(await screen.findByText("Urządzenie zaktualizowane")).toBeInTheDocument()
    expect(receivedBody).toEqual({ vehicle_id: null })
    const row = screen.getByText(testDevice.device_id).closest("tr")
    await waitFor(() => {
      expect(row).toHaveTextContent("Nieprzypisany")
    })
  })

  it("maps unknown vehicle 422 and missing device 404 errors", async () => {
    const user = userEvent.setup()
    mockVehicles()
    let listCalls = 0
    server.use(
      http.get(apiUrl("/devices"), () => {
        listCalls += 1
        return devicesBody([testDevice])
      }),
      http.patch(apiUrl(`/devices/${testDevice.id}`), () =>
        validationResponse([
          {
            field: "vehicle_id",
            code: "unknown_vehicle",
            message: "Vehicle does not exist.",
          },
        ]),
      ),
    )
    renderPage()
    let dialog = await openEditDialog()

    await waitFor(() => {
      expect(
        within(dialog).getByRole("option", { name: /Ford Focus/ }),
      ).toBeInTheDocument()
    })
    await user.selectOptions(
      within(dialog).getByLabelText("Pojazd"),
      String(secondVehicle.id),
    )
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(
      await within(dialog).findByText(DEVICE_VEHICLE_NOT_FOUND_ERROR),
    ).toBeInTheDocument()
    expect(within(dialog).getByLabelText("Pojazd")).toHaveAttribute(
      "aria-invalid",
      "true",
    )

    await user.click(within(dialog).getByRole("button", { name: "Anuluj" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })

    server.use(
      http.patch(apiUrl(`/devices/${testDevice.id}`), () =>
        problemResponse(404),
      ),
    )
    dialog = await openEditDialog()
    await waitFor(() => {
      expect(
        within(dialog).getByRole("option", { name: /Ford Focus/ }),
      ).toBeInTheDocument()
    })
    await user.selectOptions(
      within(dialog).getByLabelText("Pojazd"),
      String(secondVehicle.id),
    )
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(
      await within(dialog).findByText(DEVICE_NOT_FOUND_ERROR),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(listCalls).toBe(2)
    })
  })
})
