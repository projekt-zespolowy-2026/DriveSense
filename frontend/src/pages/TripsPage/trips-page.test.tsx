import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type {
  Trip,
  TripList,
  Vehicle,
  VehicleList,
} from "@/api/generated/model"
import {
  formatDateTime,
  formatDuration,
  TRIPS_PAGE_SIZE,
} from "@/lib/trip-format"
import { TEST_API_BASE_URL, problemResponse } from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import { TripsPage } from "./trips-page"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

const testRoutes = [
  { path: "/driver/trips", element: <TripsPage role="driver" /> },
  { path: "/mechanic/trips", element: <TripsPage role="mechanic" /> },
]

function makeTrip(id: number, overrides: Partial<Trip> = {}): Trip {
  return {
    id,
    device_id: `device-${id}`,
    vehicle_id: 7,
    vin: "WAUZZZ8V0JA123456",
    start_time: "2026-12-01T10:00:00Z",
    end_time: "2026-12-01T10:25:00Z",
    source: "device",
    dtc_codes: [],
    created_at: "2026-12-01T10:25:00Z",
    ...overrides,
  }
}

function makeVehicle(id: number, overrides: Partial<Vehicle> = {}): Vehicle {
  return {
    id,
    vin: "WAUZZZ8V0JA123456",
    make: "Skoda",
    model: "Octavia",
    year: 2021,
    owner_id: 17,
    status: "active",
    ...overrides,
  }
}

function tripListResponse(overrides: Partial<TripList> = {}) {
  return HttpResponse.json({
    items: [],
    total: 0,
    limit: TRIPS_PAGE_SIZE,
    offset: 0,
    ...overrides,
  } satisfies TripList)
}

function vehicleListHandler(vehicles: Vehicle[] = [makeVehicle(7)]) {
  return http.get(apiUrl("/vehicles"), () =>
    HttpResponse.json({
      items: vehicles,
      total: vehicles.length,
      limit: 200,
      offset: 0,
    } satisfies VehicleList),
  )
}

describe("TripsPage", () => {
  it("renders trip rows with formatted details, source labels, DTC badges and vehicle filter", async () => {
    let tripsParams: URLSearchParams | undefined
    let vehiclesParams: URLSearchParams | undefined
    const trips = [
      makeTrip(11, {
        vehicle_id: 7,
        vin: "WAUZZZ8V0JA123456",
        source: "device",
        dtc_codes: ["P0420", "P0300"],
        start_time: "2026-12-01T10:00:00Z",
        end_time: "2026-12-01T10:25:00Z",
      }),
      makeTrip(12, {
        vehicle_id: null,
        vin: null,
        source: "import_csv",
        dtc_codes: [],
        start_time: "2026-11-30T08:15:00Z",
        end_time: "2026-11-30T08:15:45Z",
      }),
    ]

    server.use(
      http.get(apiUrl("/trips"), ({ request }) => {
        tripsParams = new URL(request.url).searchParams
        return tripListResponse({
          items: trips,
          total: trips.length,
          limit: TRIPS_PAGE_SIZE,
          offset: 0,
        })
      }),
      http.get(apiUrl("/vehicles"), ({ request }) => {
        vehiclesParams = new URL(request.url).searchParams
        return HttpResponse.json({
          items: [makeVehicle(7)],
          total: 1,
          limit: 200,
          offset: 0,
        } satisfies VehicleList)
      }),
    )

    renderWithRouter(testRoutes, { initialEntries: ["/driver/trips"] })

    expect(
      await screen.findByRole("heading", { name: "Trasy" }),
    ).toBeInTheDocument()

    const firstLink = await screen.findByRole("link", {
      name: "Szczegóły trasy #11",
    })
    expect(firstLink).toHaveAttribute("href", "/driver/trips/11")
    expect(firstLink).toHaveTextContent("Szczegóły")

    const secondLink = screen.getByRole("link", {
      name: "Szczegóły trasy #12",
    })
    expect(secondLink).toHaveAttribute("href", "/driver/trips/12")

    const firstRow = firstLink.closest("tr")
    const secondRow = secondLink.closest("tr")
    expect(firstRow).not.toBeNull()
    expect(secondRow).not.toBeNull()
    if (!firstRow || !secondRow) {
      throw new Error("Expected trip table rows")
    }

    expect(
      within(firstRow).getByText(formatDateTime("2026-12-01T10:00:00Z")),
    ).toBeInTheDocument()
    expect(
      within(firstRow).getByText(
        formatDuration("2026-12-01T10:00:00Z", "2026-12-01T10:25:00Z"),
      ),
    ).toBeInTheDocument()
    expect(within(firstRow).getByText("WAUZZZ8V0JA123456")).toBeInTheDocument()
    expect(within(firstRow).getByText("Pojazd #7")).toBeInTheDocument()
    expect(within(firstRow).getByText("Urządzenie")).toBeInTheDocument()
    expect(within(firstRow).getByText("P0420")).toBeInTheDocument()
    expect(within(firstRow).getByText("P0300")).toBeInTheDocument()

    expect(
      within(secondRow).getByText(formatDateTime("2026-11-30T08:15:00Z")),
    ).toBeInTheDocument()
    expect(
      within(secondRow).getByText(
        formatDuration("2026-11-30T08:15:00Z", "2026-11-30T08:15:45Z"),
      ),
    ).toBeInTheDocument()
    expect(within(secondRow).getByText("Import CSV")).toBeInTheDocument()
    expect(within(secondRow).getByText("Brak")).toBeInTheDocument()

    expect(screen.getByText(/Wyświetlane 1–2 z 2/)).toBeInTheDocument()
    expect(screen.getByText(/Strona 1 z 1/)).toBeInTheDocument()

    expect(tripsParams?.get("limit")).toBe(String(TRIPS_PAGE_SIZE))
    expect(tripsParams?.get("offset")).toBe("0")
    expect(tripsParams?.get("vehicle_id")).toBeNull()
    expect(vehiclesParams?.get("limit")).toBe("200")

    const select = screen.getByLabelText("Pojazd")
    expect(select).toBeEnabled()
    expect(
      await within(select).findByRole("option", {
        name: "Skoda Octavia (WAUZZZ8V0JA123456)",
      }),
    ).toBeInTheDocument()
    expect(
      within(select).getByRole("option", { name: "Wszystkie pojazdy" }),
    ).toBeInTheDocument()
  })

  it("links mechanic rows to mechanic trip details", async () => {
    server.use(
      http.get(apiUrl("/trips"), () =>
        tripListResponse({
          items: [makeTrip(5)],
          total: 1,
        }),
      ),
      vehicleListHandler(),
    )

    renderWithRouter(testRoutes, { initialEntries: ["/mechanic/trips"] })

    expect(
      await screen.findByRole("link", { name: "Szczegóły trasy #5" }),
    ).toHaveAttribute("href", "/mechanic/trips/5")
  })

  it("updates the URL and requests the next page offset while preserving the vehicle filter", async () => {
    const user = userEvent.setup()
    const requests: URLSearchParams[] = []

    server.use(
      http.get(apiUrl("/trips"), ({ request }) => {
        const params = new URL(request.url).searchParams
        requests.push(params)
        const offset = Number(params.get("offset") ?? "0")
        const limit = TRIPS_PAGE_SIZE
        const total = 45
        const items = Array.from(
          { length: Math.max(0, Math.min(limit, total - offset)) },
          (_, index) => makeTrip(offset + index + 1),
        )
        return tripListResponse({ items, total, limit, offset })
      }),
      vehicleListHandler(),
    )

    const { router } = renderWithRouter(testRoutes, {
      initialEntries: ["/driver/trips?vehicle_id=7"],
    })

    expect(
      await screen.findByRole("link", { name: "Szczegóły trasy #1" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Poprzednia" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Następna" })).toBeEnabled()
    expect(screen.getByText(/Strona 1 z 3/)).toBeInTheDocument()
    expect(screen.getByText(/Wyświetlane 1–20 z 45/)).toBeInTheDocument()
    expect(requests).toHaveLength(1)
    expect(requests[0]?.get("limit")).toBe(String(TRIPS_PAGE_SIZE))
    expect(requests[0]?.get("offset")).toBe("0")
    expect(requests[0]?.get("vehicle_id")).toBe("7")

    await user.click(screen.getByRole("button", { name: "Następna" }))

    expect(
      await screen.findByRole("link", { name: "Szczegóły trasy #21" }),
    ).toBeInTheDocument()
    const page2Search = new URLSearchParams(router.state.location.search)
    expect(page2Search.get("page")).toBe("2")
    expect(page2Search.get("vehicle_id")).toBe("7")
    await waitFor(() => {
      expect(requests).toHaveLength(2)
    })
    expect(requests[1]?.get("offset")).toBe("20")
    expect(requests[1]?.get("limit")).toBe(String(TRIPS_PAGE_SIZE))
    expect(requests[1]?.get("vehicle_id")).toBe("7")
    expect(screen.getByText(/Strona 2 z 3/)).toBeInTheDocument()
    expect(screen.getByText(/Wyświetlane 21–40 z 45/)).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Poprzednia" }))

    expect(
      await screen.findByRole("link", { name: "Szczegóły trasy #1" }),
    ).toBeInTheDocument()
    const page1Search = new URLSearchParams(router.state.location.search)
    expect(page1Search.get("page")).toBeNull()
    expect(page1Search.get("vehicle_id")).toBe("7")
    await waitFor(() => {
      expect(requests).toHaveLength(3)
    })
    expect(requests[2]?.get("offset")).toBe("0")
    expect(requests[2]?.get("vehicle_id")).toBe("7")
  })

  it("disables next page on the last page", async () => {
    server.use(
      http.get(apiUrl("/trips"), () =>
        tripListResponse({
          items: [makeTrip(41)],
          total: 41,
          limit: TRIPS_PAGE_SIZE,
          offset: 40,
        }),
      ),
      vehicleListHandler(),
    )

    renderWithRouter(testRoutes, {
      initialEntries: ["/driver/trips?page=3"],
    })

    expect(
      await screen.findByRole("link", { name: "Szczegóły trasy #41" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Poprzednia" })).toBeEnabled()
    expect(screen.getByRole("button", { name: "Następna" })).toBeDisabled()
    expect(screen.getByText(/Strona 3 z 3/)).toBeInTheDocument()
  })

  it("sets vehicle_id from the filter and resets pagination to page 1", async () => {
    const user = userEvent.setup()
    const requests: URLSearchParams[] = []

    server.use(
      http.get(apiUrl("/trips"), ({ request }) => {
        const params = new URL(request.url).searchParams
        requests.push(params)
        const offset = Number(params.get("offset") ?? "0")
        const vehicleId = params.get("vehicle_id")
        const total = vehicleId ? 3 : 45
        const limit = TRIPS_PAGE_SIZE
        const count = Math.max(0, Math.min(limit, total - offset))
        const items = Array.from({ length: count }, (_, index) =>
          makeTrip(offset + index + 1, {
            vehicle_id: vehicleId ? Number(vehicleId) : 7,
          }),
        )
        return tripListResponse({ items, total, limit, offset })
      }),
      vehicleListHandler([
        makeVehicle(7),
        makeVehicle(8, {
          vin: "WVWZZZ1KZ6W123456",
          make: "VW",
          model: "Golf",
        }),
      ]),
    )

    const { router } = renderWithRouter(testRoutes, {
      initialEntries: ["/driver/trips?page=2"],
    })

    expect(
      await screen.findByRole("link", { name: "Szczegóły trasy #21" }),
    ).toBeInTheDocument()
    expect(
      new URLSearchParams(router.state.location.search).get("page"),
    ).toBe("2")
    expect(
      await screen.findByRole("option", {
        name: "VW Golf (WVWZZZ1KZ6W123456)",
      }),
    ).toBeInTheDocument()

    const select = screen.getByLabelText("Pojazd")
    await user.selectOptions(select, "8")

    await waitFor(() => {
      const search = new URLSearchParams(router.state.location.search)
      expect(search.get("vehicle_id")).toBe("8")
      expect(search.get("page")).toBeNull()
    })
    expect(select).toHaveValue("8")

    await waitFor(() => {
      expect(
        requests.some(
          (params) =>
            params.get("vehicle_id") === "8" &&
            params.get("offset") === "0",
        ),
      ).toBe(true)
    })
    const filteredRequest = requests.find(
      (params) => params.get("vehicle_id") === "8",
    )
    expect(filteredRequest?.get("limit")).toBe(String(TRIPS_PAGE_SIZE))
    expect(filteredRequest?.get("offset")).toBe("0")
    expect(
      await screen.findByRole("link", { name: "Szczegóły trasy #1" }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Strona 1 z 1/)).toBeInTheDocument()
  })

  it("shows an unfiltered empty state without a clear-filter action", async () => {
    let tripsParams: URLSearchParams | undefined
    server.use(
      http.get(apiUrl("/trips"), ({ request }) => {
        tripsParams = new URL(request.url).searchParams
        return tripListResponse()
      }),
      vehicleListHandler([]),
    )

    renderWithRouter(testRoutes, { initialEntries: ["/mechanic/trips"] })

    expect(await screen.findByText("Brak tras")).toBeInTheDocument()
    expect(
      screen.getByText("Nie znaleziono żadnych tras do wyświetlenia."),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Wyczyść filtr" }),
    ).not.toBeInTheDocument()
    expect(tripsParams?.get("vehicle_id")).toBeNull()
  })

  it("shows a filtered empty state message and clears the vehicle filter", async () => {
    const user = userEvent.setup()
    const requests: URLSearchParams[] = []

    server.use(
      http.get(apiUrl("/trips"), ({ request }) => {
        const params = new URL(request.url).searchParams
        requests.push(params)
        const filtered = params.get("vehicle_id") === "7"
        return tripListResponse({
          items: filtered ? [] : [makeTrip(9)],
          total: filtered ? 0 : 1,
        })
      }),
      vehicleListHandler(),
    )

    const { router } = renderWithRouter(testRoutes, {
      initialEntries: ["/driver/trips?vehicle_id=7"],
    })

    expect(
      await screen.findByText("Brak tras dla wybranego pojazdu"),
    ).toBeInTheDocument()
    expect(requests[0]?.get("vehicle_id")).toBe("7")

    await user.click(screen.getByRole("button", { name: "Wyczyść filtr" }))

    expect(
      await screen.findByRole("link", { name: "Szczegóły trasy #9" }),
    ).toBeInTheDocument()
    expect(
      new URLSearchParams(router.state.location.search).get("vehicle_id"),
    ).toBeNull()
    expect(requests[requests.length - 1]?.get("vehicle_id")).toBeNull()
    expect(
      screen.queryByText("Brak tras dla wybranego pojazdu"),
    ).not.toBeInTheDocument()
  })

  it("shows an error alert and recovers after retrying", async () => {
    const user = userEvent.setup()
    let tripsCalls = 0

    server.use(
      http.get(apiUrl("/trips"), () => {
        tripsCalls += 1
        if (tripsCalls === 1) {
          return problemResponse(500)
        }
        return tripListResponse({
          items: [makeTrip(42)],
          total: 1,
        })
      }),
      vehicleListHandler(),
    )

    renderWithRouter(testRoutes, { initialEntries: ["/driver/trips"] })

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nie udało się wczytać tras",
    )
    expect(
      screen.queryByRole("link", { name: "Szczegóły trasy #42" }),
    ).not.toBeInTheDocument()

    await user.click(
      screen.getByRole("button", { name: "Spróbuj ponownie" }),
    )

    expect(
      await screen.findByRole("link", { name: "Szczegóły trasy #42" }),
    ).toBeInTheDocument()
    expect(tripsCalls).toBe(2)
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("keeps the trip list available when loading vehicles fails", async () => {
    server.use(
      http.get(apiUrl("/trips"), () =>
        tripListResponse({
          items: [makeTrip(3)],
          total: 1,
        }),
      ),
      http.get(apiUrl("/vehicles"), () => problemResponse(500)),
    )

    renderWithRouter(testRoutes, { initialEntries: ["/mechanic/trips"] })

    expect(
      await screen.findByRole("link", { name: "Szczegóły trasy #3" }),
    ).toBeInTheDocument()
    expect(
      await screen.findByText("Nie udało się wczytać listy pojazdów."),
    ).toBeInTheDocument()

    const select = screen.getByLabelText("Pojazd")
    expect(select).toBeDisabled()
    expect(
      within(select).getByRole("option", { name: "Wszystkie pojazdy" }),
    ).toBeInTheDocument()
  })

  it("falls back to defaults for invalid page and vehicle_id params", async () => {
    let tripsParams: URLSearchParams | undefined

    server.use(
      http.get(apiUrl("/trips"), ({ request }) => {
        tripsParams = new URL(request.url).searchParams
        return tripListResponse()
      }),
      vehicleListHandler(),
    )

    renderWithRouter(testRoutes, {
      initialEntries: ["/driver/trips?page=-2&vehicle_id=0"],
    })

    expect(await screen.findByText("Brak tras")).toBeInTheDocument()
    expect(tripsParams?.get("limit")).toBe(String(TRIPS_PAGE_SIZE))
    expect(tripsParams?.get("offset")).toBe("0")
    expect(tripsParams?.get("vehicle_id")).toBeNull()
  })

  it("handles an out-of-range page gracefully and returns to the first page", async () => {
    const user = userEvent.setup()
    const offsets: string[] = []

    server.use(
      http.get(apiUrl("/trips"), ({ request }) => {
        const params = new URL(request.url).searchParams
        const offset = Number(params.get("offset") ?? "0")
        offsets.push(String(offset))
        if (offset > 0) {
          return tripListResponse({
            items: [],
            total: 5,
            limit: TRIPS_PAGE_SIZE,
            offset,
          })
        }
        return tripListResponse({
          items: [1, 2, 3, 4, 5].map((id) => makeTrip(id)),
          total: 5,
          limit: TRIPS_PAGE_SIZE,
          offset: 0,
        })
      }),
      vehicleListHandler(),
    )

    const { router } = renderWithRouter(testRoutes, {
      initialEntries: ["/driver/trips?page=99&vehicle_id=7"],
    })

    expect(await screen.findByText("Brak tras na tej stronie")).toBeInTheDocument()
    expect(
      screen.getByText(
        /Strona 99 wykracza poza dostępny zakres \(dostępne strony: 1\)/,
      ),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole("button", { name: "Przejdź do pierwszej strony" }),
    )

    expect(
      await screen.findByRole("link", { name: "Szczegóły trasy #1" }),
    ).toBeInTheDocument()
    const search = new URLSearchParams(router.state.location.search)
    expect(search.get("page")).toBeNull()
    expect(search.get("vehicle_id")).toBe("7")
    expect(offsets).toEqual(["1960", "0"])
  })
})
