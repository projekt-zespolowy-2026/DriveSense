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
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import { AdminDevicesPage } from "./admin-devices-page"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

function makeDevice(id: number, overrides: Partial<Device> = {}): Device {
  return {
    id,
    device_id: `device-${id}`,
    vehicle_id: testVehicle.id,
    status: "active",
    last_seen_at: "2026-11-01T11:06:41Z",
    ...overrides,
  }
}

function renderPage(initialEntry = "/admin/devices") {
  return renderWithRouter(
    [{ path: "/admin/devices", element: <AdminDevicesPage /> }],
    { initialEntries: [initialEntry] },
  )
}

describe("AdminDevicesPage list", () => {
  it("renders devices with vehicle, status and last seen information", async () => {
    const requests: URLSearchParams[] = []
    server.use(
      http.get(apiUrl("/devices"), ({ request }) => {
        requests.push(new URL(request.url).searchParams)
        return HttpResponse.json({
          items: [
            testDevice,
            makeDevice(2, {
              device_id: "ESP32-REVOKED",
              vehicle_id: null,
              status: "revoked",
              last_seen_at: null,
            }),
            makeDevice(3, { vehicle_id: 99 }),
          ],
          total: 3,
          limit: 20,
          offset: 0,
        } satisfies DeviceList)
      }),
      http.get(apiUrl("/vehicles"), () =>
        HttpResponse.json({
          items: [testVehicle],
          total: 1,
          limit: 200,
          offset: 0,
        } satisfies VehicleList),
      ),
    )
    renderPage()

    expect(
      await screen.findByRole("heading", { name: "Urządzenia" }),
    ).toBeInTheDocument()
    const table = await screen.findByRole("table")
    const rows = within(table).getAllByRole("row")
    expect(rows).toHaveLength(4)
    expect(rows[1]).toHaveTextContent(testDevice.device_id)
    expect(rows[1]).toHaveTextContent(
      "Skoda Octavia (WAUZZZ8V0JA123456)",
    )
    expect(rows[1]).toHaveTextContent("Aktywne")
    expect(rows[1]).not.toHaveTextContent("Brak połączenia")
    expect(rows[2]).toHaveTextContent("ESP32-REVOKED")
    expect(rows[2]).toHaveTextContent("Nieprzypisany")
    expect(rows[2]).toHaveTextContent("Odwołane")
    expect(rows[2]).toHaveTextContent("Brak połączenia")
    expect(rows[3]).toHaveTextContent("Pojazd #99")

    expect(screen.getByText("Wyświetlane 1–3 z 3")).toBeInTheDocument()
    expect(screen.getByText("Strona 1 z 1")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Poprzednia" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Następna" })).toBeDisabled()
    expect(requests).toHaveLength(1)
    expect(requests[0].get("limit")).toBe("20")
    expect(requests[0].get("offset")).toBe("0")
  })

  it("loads all vehicle lookup pages to resolve assignments", async () => {
    const vehicleRequests: URLSearchParams[] = []
    const secondVehicle: Vehicle = {
      ...testVehicle,
      id: 8,
      vin: "WVGZZZ1TZ6W121203",
      make: "Ford",
      model: "Focus",
    }
    server.use(
      http.get(apiUrl("/devices"), () =>
        HttpResponse.json({
          items: [makeDevice(1, { vehicle_id: 8 })],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies DeviceList),
      ),
      http.get(apiUrl("/vehicles"), ({ request }) => {
        const params = new URL(request.url).searchParams
        vehicleRequests.push(params)
        const offset = Number(params.get("offset") ?? 0)
        const vehicles = offset === 0 ? [testVehicle] : [secondVehicle]
        return HttpResponse.json({
          items: vehicles,
          total: 2,
          limit: 200,
          offset,
        } satisfies VehicleList)
      }),
    )
    renderPage()

    expect(
      await screen.findByText("Ford Focus (WVGZZZ1TZ6W121203)"),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(
        vehicleRequests.map((params) => params.get("offset")),
      ).toEqual(["0", "1"])
    })
  })

  it("paginates with limit and offset and keeps the page in the URL", async () => {
    const offsets: string[] = []
    server.use(
      http.get(apiUrl("/devices"), ({ request }) => {
        const offset = Number(
          new URL(request.url).searchParams.get("offset") ?? 0,
        )
        offsets.push(String(offset))
        const items =
          offset === 20
            ? Array.from({ length: 5 }, (_, index) =>
                makeDevice(offset + index + 1),
              )
            : [makeDevice(1)]
        return HttpResponse.json({
          items,
          total: 25,
          limit: 20,
          offset,
        } satisfies DeviceList)
      }),
    )
    const { router } = renderPage("/admin/devices?page=2")

    expect(await screen.findByText("device-21")).toBeInTheDocument()
    expect(screen.getByText("Wyświetlane 21–25 z 25")).toBeInTheDocument()
    expect(screen.getByText("Strona 2 z 2")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Następna" })).toBeDisabled()

    await userEvent.click(
      screen.getByRole("button", { name: "Poprzednia" }),
    )

    expect(await screen.findByText("device-1")).toBeInTheDocument()
    expect(router.state.location.search).toBe("")
    expect(screen.getByText("Wyświetlane 1–1 z 25")).toBeInTheDocument()
    expect(screen.getByText("Strona 1 z 2")).toBeInTheDocument()
    await waitFor(() => {
      expect(offsets).toEqual(["20", "0"])
    })
  })

  it("treats an invalid page parameter as the first page", async () => {
    const offsets: string[] = []
    server.use(
      http.get(apiUrl("/devices"), ({ request }) => {
        offsets.push(new URL(request.url).searchParams.get("offset") ?? "")
        return HttpResponse.json({
          items: [testDevice],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies DeviceList)
      }),
    )
    renderPage("/admin/devices?page=abc")

    expect(await screen.findByText(testDevice.device_id)).toBeInTheDocument()
    await waitFor(() => {
      expect(offsets).toEqual(["0"])
    })
  })

  it("shows the empty state when there are no devices", async () => {
    server.use(
      http.get(apiUrl("/devices"), () =>
        HttpResponse.json({
          items: [],
          total: 0,
          limit: 20,
          offset: 0,
        } satisfies DeviceList),
      ),
    )
    renderPage()

    expect(await screen.findByText("Brak urządzeń")).toBeInTheDocument()
    expect(
      screen.getByText("Nie znaleziono żadnych urządzeń do wyświetlenia."),
    ).toBeInTheDocument()
  })

  it("shows an out-of-range state and returns to the first page", async () => {
    const offsets: string[] = []
    server.use(
      http.get(apiUrl("/devices"), ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get("offset"))
        offsets.push(String(offset))
        return HttpResponse.json({
          items: offset === 0 ? [makeDevice(1)] : [],
          total: 25,
          limit: 20,
          offset,
        } satisfies DeviceList)
      }),
    )
    const { router } = renderPage("/admin/devices?page=3")

    expect(
      await screen.findByText("Brak urządzeń na tej stronie"),
    ).toBeInTheDocument()
    expect(screen.getByText(/dostępne strony: 1–2/)).toBeInTheDocument()

    await userEvent.click(
      screen.getByRole("button", { name: "Przejdź do pierwszej strony" }),
    )

    expect(await screen.findByText("device-1")).toBeInTheDocument()
    expect(router.state.location.search).toBe("")
    await waitFor(() => {
      expect(offsets).toEqual(["40", "0"])
    })
  })

  it("shows an error, retries and recovers", async () => {
    let calls = 0
    server.use(
      http.get(apiUrl("/devices"), () => {
        calls += 1
        if (calls === 1) {
          return problemResponse(500)
        }
        return HttpResponse.json({
          items: [testDevice],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies DeviceList)
      }),
    )
    renderPage()

    expect(
      await screen.findByText("Nie udało się wczytać urządzeń"),
    ).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole("button", { name: "Spróbuj ponownie" }),
    )

    expect(await screen.findByText(testDevice.device_id)).toBeInTheDocument()
    expect(calls).toBe(2)
  })
})
