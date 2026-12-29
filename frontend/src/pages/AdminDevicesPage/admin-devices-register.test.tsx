import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type {
  Device,
  DeviceList,
  DeviceWithToken,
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
  DEVICE_VEHICLE_NOT_FOUND_ERROR,
  DUPLICATE_DEVICE_ID_ERROR,
} from "./device-errors"
import { DEVICE_ID_REQUIRED_ERROR, DEVICE_ID_TOO_LONG_ERROR } from "./device-schema"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`
const TOKEN = "kT3v9mQ2xLwR8pZ0aN5cYhJ7dFbU1eGsVo4iXrW6tAE"

const inactiveVehicle: Vehicle = {
  ...testVehicle,
  id: 8,
  vin: "WVGZZZ1TZ6W121203",
  make: "Ford",
  model: "Focus",
  status: "inactive",
}

function makeDevice(id: number): Device {
  return {
    ...testDevice,
    id,
    device_id: `device-${id}`,
  }
}

function renderPage() {
  return renderWithRouter(
    [{ path: "/admin/devices", element: <AdminDevicesPage /> }],
    { initialEntries: ["/admin/devices"] },
  )
}

function mockVehicles(vehicles: Vehicle[] = [testVehicle, inactiveVehicle]) {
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

async function openRegisterDialog() {
  await userEvent.click(
    await screen.findByRole("button", { name: "Zarejestruj urządzenie" }),
  )
  return screen.findByRole("dialog", { name: "Zarejestruj urządzenie" })
}

describe("AdminDevicesPage register", () => {
  it("validates the device id, registers without a vehicle, shows the token once and refreshes the list", async () => {
    const user = userEvent.setup()
    mockVehicles()
    let receivedBody: unknown
    const devices: Device[] = []
    server.use(
      http.get(apiUrl("/devices"), () =>
        HttpResponse.json({
          items: devices,
          total: devices.length,
          limit: 20,
          offset: 0,
        } satisfies DeviceList),
      ),
      http.post(apiUrl("/devices"), async ({ request }) => {
        receivedBody = await request.json()
        const created: DeviceWithToken = {
          ...testDevice,
          device_id: "ESP32-NEW",
          token: TOKEN,
        }
        devices.push(created)
        return HttpResponse.json(created, { status: 201 })
      }),
    )
    renderPage()
    await screen.findByText("Brak urządzeń")

    const dialog = await openRegisterDialog()
    await user.click(
      within(dialog).getByRole("button", { name: "Zarejestruj urządzenie" }),
    )
    expect(within(dialog).getByText(DEVICE_ID_REQUIRED_ERROR)).toBeInTheDocument()
    expect(receivedBody).toBeUndefined()

    await user.type(within(dialog).getByLabelText("Identyfikator urządzenia"), "a".repeat(65))
    await user.click(
      within(dialog).getByRole("button", { name: "Zarejestruj urządzenie" }),
    )
    expect(within(dialog).getByText(DEVICE_ID_TOO_LONG_ERROR)).toBeInTheDocument()

    await user.clear(within(dialog).getByLabelText("Identyfikator urządzenia"))
    await user.type(
      within(dialog).getByLabelText("Identyfikator urządzenia"),
      "  ESP32-NEW ",
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Zarejestruj urządzenie" }),
    )

    expect(await screen.findByText("Urządzenie zarejestrowane")).toBeInTheDocument()
    expect(receivedBody).toEqual({ device_id: "ESP32-NEW" })
    const tokenDialog = await screen.findByRole("dialog", {
      name: "Token urządzenia",
    })
    expect(within(tokenDialog).getByLabelText("Token")).toHaveValue(TOKEN)
    expect(
      screen.queryByRole("dialog", { name: "Zarejestruj urządzenie" }),
    ).not.toBeInTheDocument()
    expect(await screen.findByText("ESP32-NEW")).toBeInTheDocument()

    await user.click(
      within(tokenDialog).getByRole("button", {
        name: "Zamknij, zapisałem token",
      }),
    )
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Token urządzenia" }),
      ).not.toBeInTheDocument()
    })
    expect(screen.queryByLabelText("Token")).not.toBeInTheDocument()
  })

  it("assigns a vehicle on registration and offers all vehicles with their status", async () => {
    const user = userEvent.setup()
    mockVehicles()
    let receivedBody: unknown
    server.use(
      http.get(apiUrl("/devices"), () =>
        HttpResponse.json({
          items: [],
          total: 0,
          limit: 20,
          offset: 0,
        } satisfies DeviceList),
      ),
      http.post(apiUrl("/devices"), async ({ request }) => {
        receivedBody = await request.json()
        return HttpResponse.json(
          {
            ...testDevice,
            device_id: "ESP32-2",
            vehicle_id: inactiveVehicle.id,
            token: TOKEN,
          } satisfies DeviceWithToken,
          { status: 201 },
        )
      }),
    )
    renderPage()
    await screen.findByText("Brak urządzeń")

    const dialog = await openRegisterDialog()
    await waitFor(() => {
      expect(
        within(dialog).getByRole("option", {
          name: "Ford Focus (WVGZZZ1TZ6W121203) – Nieaktywny",
        }),
      ).toBeInTheDocument()
    })
    expect(
      within(dialog).getByRole("option", {
        name: "Skoda Octavia (WAUZZZ8V0JA123456) – Aktywny",
      }),
    ).toBeInTheDocument()
    await user.type(
      within(dialog).getByLabelText("Identyfikator urządzenia"),
      "ESP32-2",
    )
    await user.selectOptions(
      within(dialog).getByLabelText("Pojazd"),
      String(inactiveVehicle.id),
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Zarejestruj urządzenie" }),
    )

    expect(await screen.findByText("Token urządzenia")).toBeInTheDocument()
    expect(receivedBody).toEqual({
      device_id: "ESP32-2",
      vehicle_id: inactiveVehicle.id,
    })
  })

  it("moves to the page containing the new device after registration", async () => {
    const user = userEvent.setup()
    mockVehicles([])
    const devices = Array.from({ length: 20 }, (_, index) =>
      makeDevice(index + 1),
    )
    const offsets: number[] = []
    server.use(
      http.get(apiUrl("/devices"), ({ request }) => {
        const url = new URL(request.url)
        const limit = Number(url.searchParams.get("limit") ?? 20)
        const offset = Number(url.searchParams.get("offset") ?? 0)
        offsets.push(offset)
        return HttpResponse.json({
          items: devices.slice(offset, offset + limit),
          total: devices.length,
          limit,
          offset,
        } satisfies DeviceList)
      }),
      http.post(apiUrl("/devices"), () => {
        const created: DeviceWithToken = {
          ...makeDevice(21),
          device_id: "device-21",
          token: TOKEN,
        }
        devices.push(created)
        return HttpResponse.json(created, { status: 201 })
      }),
    )
    const { router } = renderPage()
    await screen.findByText("Wyświetlane 1–20 z 20")

    const dialog = await openRegisterDialog()
    await user.type(
      within(dialog).getByLabelText("Identyfikator urządzenia"),
      "device-21",
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Zarejestruj urządzenie" }),
    )

    expect(await screen.findByText("Token urządzenia")).toBeInTheDocument()
    expect(router.state.location.search).toBe("?page=2")
    await waitFor(() => {
      expect(offsets).toContain(20)
    })
    await user.click(
      screen.getByRole("button", { name: "Zamknij, zapisałem token" }),
    )
    expect(await screen.findByText("Strona 2 z 2")).toBeInTheDocument()
  })

  it("maps duplicate device id and unknown vehicle errors to their fields", async () => {
    const user = userEvent.setup()
    mockVehicles()
    server.use(
      http.get(apiUrl("/devices"), () =>
        HttpResponse.json({
          items: [],
          total: 0,
          limit: 20,
          offset: 0,
        } satisfies DeviceList),
      ),
      http.post(apiUrl("/devices"), () => problemResponse(409)),
    )
    renderPage()
    await screen.findByText("Brak urządzeń")

    let dialog = await openRegisterDialog()
    await user.type(
      within(dialog).getByLabelText("Identyfikator urządzenia"),
      "ESP32",
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Zarejestruj urządzenie" }),
    )
    expect(
      await within(dialog).findByText(DUPLICATE_DEVICE_ID_ERROR),
    ).toBeInTheDocument()

    await user.click(within(dialog).getByRole("button", { name: "Anuluj" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })

    server.use(
      http.post(apiUrl("/devices"), () =>
        validationResponse([
          {
            field: "vehicle_id",
            code: "unknown_vehicle",
            message: "Vehicle does not exist.",
          },
        ]),
      ),
    )
    dialog = await openRegisterDialog()
    await waitFor(() => {
      expect(
        within(dialog).getByRole("option", { name: /Skoda Octavia/ }),
      ).toBeInTheDocument()
    })
    await user.type(
      within(dialog).getByLabelText("Identyfikator urządzenia"),
      "ESP32-X",
    )
    await user.selectOptions(
      within(dialog).getByLabelText("Pojazd"),
      String(testVehicle.id),
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Zarejestruj urządzenie" }),
    )

    expect(
      await within(dialog).findByText(DEVICE_VEHICLE_NOT_FOUND_ERROR),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByLabelText("Pojazd"),
    ).toHaveAttribute("aria-invalid", "true")
  })
})
