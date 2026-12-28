import { act, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type {
  DtcCode,
  Trip,
  TripList,
  Vehicle,
  VehicleList,
} from "@/api/generated/model"
import {
  formatDateTime,
  formatDuration,
  MECHANIC_RECENT_TRIPS_LIMIT,
} from "@/lib/trip-format"
import { VEHICLES_LIMIT } from "@/lib/vehicle-format"
import { TEST_API_BASE_URL, problemResponse } from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import { MechanicHomePage } from "./mechanic-home-page"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

const testRoutes = [{ path: "/mechanic", element: <MechanicHomePage /> }]

const dtcEntries: Record<string, DtcCode> = {
  P0115: {
    code: "P0115",
    description_pl:
      "Usterka obwodu czujnika temperatury cieczy chłodzącej silnika",
    severity: "moderate",
    driver_advice:
      "Możesz ostrożnie dojechać do serwisu, ale wskaźnik temperatury może pokazywać błędne wartości.",
    mechanic_advice: "Sprawdź czujnik ECT oraz wiązkę.",
  },
  P0128: {
    code: "P0128",
    description_pl:
      "Temperatura cieczy chłodzącej poniżej temperatury regulacji termostatu",
    severity: "info",
    driver_advice: "Silnik nagrzewa się wolniej, niż powinien.",
  },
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

function mockVehicles(
  vehicles: Vehicle[],
  onRequest?: (url: URL) => void,
) {
  server.use(
    http.get(apiUrl("/vehicles"), ({ request }) => {
      onRequest?.(new URL(request.url))
      return HttpResponse.json({
        items: vehicles,
        total: vehicles.length,
        limit: VEHICLES_LIMIT,
        offset: 0,
      } satisfies VehicleList)
    }),
  )
}

function mockTrips(trips: Trip[], onRequest?: (url: URL) => void) {
  server.use(
    http.get(apiUrl("/trips"), ({ request }) => {
      onRequest?.(new URL(request.url))
      return HttpResponse.json({
        items: trips,
        total: trips.length,
        limit: MECHANIC_RECENT_TRIPS_LIMIT,
        offset: 0,
      } satisfies TripList)
    }),
  )
}

function mockDtcEntries(
  entries: Record<string, DtcCode | null>,
  onRequest?: (code: string) => void,
) {
  server.use(
    http.get(`${TEST_API_BASE_URL}/dtc/:code`, ({ params }) => {
      const code = String(params.code)
      onRequest?.(code)
      const entry = entries[code]
      return entry ? HttpResponse.json(entry) : problemResponse(404)
    }),
  )
}

describe("MechanicHomePage", () => {
  it("renders the fleet, recent trips and quick actions with mechanic-scoped links", async () => {
    const vehicleRequests: URL[] = []
    const tripRequests: URL[] = []
    const trips = [
      makeTrip(11, {
        start_time: "2026-12-02T10:00:00Z",
        end_time: "2026-12-02T10:25:00Z",
        dtc_codes: ["P0115"],
      }),
      makeTrip(10, {
        start_time: "2026-12-01T09:00:00Z",
        end_time: "2026-12-01T09:45:00Z",
      }),
    ]
    mockVehicles(
      [
        makeVehicle(7),
        makeVehicle(8, {
          make: "Volkswagen",
          model: "Touran",
          year: 2006,
          vin: "WVGZZZ1TZ6W121203",
          status: "inactive",
        }),
      ],
      (url) => vehicleRequests.push(url),
    )
    mockTrips(trips, (url) => tripRequests.push(url))
    mockDtcEntries({ P0115: dtcEntries.P0115 })

    renderWithRouter(testRoutes, { initialEntries: ["/mechanic"] })

    expect(
      await screen.findByRole("heading", { name: "Mechanik" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Katalog DTC" }),
    ).toHaveAttribute("href", "/mechanic/dtc")
    expect(
      screen.getByRole("link", { name: "Importuj trasę z pliku" }),
    ).toHaveAttribute("href", "/mechanic/import")

    expect(
      await screen.findByRole("heading", { name: "Pojazdy w serwisie" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("Skoda Octavia")).toBeInTheDocument()
    expect(screen.getByText("Volkswagen Touran")).toBeInTheDocument()
    expect(screen.getByText("Aktywny")).toBeInTheDocument()
    expect(screen.getByText("Nieaktywny")).toBeInTheDocument()
    expect(
      screen.getByRole("link", {
        name: "Trasy pojazdu: Skoda Octavia (WAUZZZ8V0JA123456)",
      }),
    ).toHaveAttribute("href", "/mechanic/trips?vehicle_id=7")
    expect(
      screen.getByRole("link", {
        name: "Trasy pojazdu: Volkswagen Touran (WVGZZZ1TZ6W121203)",
      }),
    ).toHaveAttribute("href", "/mechanic/trips?vehicle_id=8")

    expect(
      await screen.findByRole("heading", { name: "Ostatnie trasy" }),
    ).toBeInTheDocument()
    expect(
      (await screen.findAllByText(formatDateTime("2026-12-02T10:00:00Z")))
        .length,
    ).toBeGreaterThanOrEqual(1)
    expect(
      screen.getByText(
        `${formatDuration(
          "2026-12-02T10:00:00Z",
          "2026-12-02T10:25:00Z",
        )} · Skoda Octavia (WAUZZZ8V0JA123456)`,
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Szczegóły trasy #11" }),
    ).toHaveAttribute("href", "/mechanic/trips/11")
    expect(
      screen.getByRole("link", { name: "Szczegóły trasy #10" }),
    ).toHaveAttribute("href", "/mechanic/trips/10")
    expect(
      screen.getByRole("link", { name: "Zobacz wszystkie trasy" }),
    ).toHaveAttribute("href", "/mechanic/trips")

    const tripDtcList = screen.getByRole("list", { name: "Kody DTC trasy #11" })
    expect(
      within(tripDtcList).getByRole("link", { name: "P0115" }),
    ).toHaveAttribute("href", "/mechanic/dtc/P0115")

    expect(vehicleRequests[0]?.searchParams.get("limit")).toBe(
      String(VEHICLES_LIMIT),
    )
    expect(tripRequests[0]?.searchParams.get("limit")).toBe(
      String(MECHANIC_RECENT_TRIPS_LIMIT),
    )
  })

  it("shows recent warnings with mechanic advice, fallback driver advice and mechanic links", async () => {
    mockVehicles([makeVehicle(7)])
    mockTrips([
      makeTrip(11, { dtc_codes: ["P0115", "P0128"] }),
    ])
    mockDtcEntries({
      P0115: dtcEntries.P0115,
      P0128: dtcEntries.P0128,
    })

    renderWithRouter(testRoutes, { initialEntries: ["/mechanic"] })

    expect(
      await screen.findByRole("heading", { name: "Ostatnie ostrzeżenia DTC" }),
    ).toBeInTheDocument()
    const warningList = await screen.findByRole("list", {
      name: "Ostrzeżenia DTC trasy #11",
    })

    expect(
      within(warningList).getByRole("link", { name: "P0115" }),
    ).toHaveAttribute("href", "/mechanic/dtc/P0115")
    expect(
      within(warningList).getByText(dtcEntries.P0115.description_pl),
    ).toBeInTheDocument()
    expect(
      within(warningList).getByText("Wskazówka dla mechanika"),
    ).toBeInTheDocument()
    expect(
      within(warningList).getByText("Sprawdź czujnik ECT oraz wiązkę."),
    ).toBeInTheDocument()
    expect(
      within(warningList).queryByText(dtcEntries.P0115.driver_advice),
    ).not.toBeInTheDocument()

    expect(
      within(warningList).getByRole("link", { name: "P0128" }),
    ).toHaveAttribute("href", "/mechanic/dtc/P0128")
    expect(
      within(warningList).getByText("Wskazówka dla kierowcy"),
    ).toBeInTheDocument()
    expect(
      within(warningList).getByText(dtcEntries.P0128.driver_advice),
    ).toBeInTheDocument()

    expect(screen.getByRole("link", { name: "Trasa #11" })).toHaveAttribute(
      "href",
      "/mechanic/trips/11",
    )
  })

  it("renders explicit empty states without DTC metadata requests", async () => {
    const codeRequests: string[] = []
    mockVehicles([])
    mockTrips([])
    mockDtcEntries({}, (code) => codeRequests.push(code))

    renderWithRouter(testRoutes, { initialEntries: ["/mechanic"] })

    expect(await screen.findByText("Brak pojazdów")).toBeInTheDocument()
    expect(
      screen.getByText("W serwisie nie ma jeszcze żadnych pojazdów."),
    ).toBeInTheDocument()
    expect(screen.getByText("Brak tras")).toBeInTheDocument()
    expect(screen.getByText("Brak ostrzeżeń DTC")).toBeInTheDocument()
    expect(
      screen.getByText("Ostatnie trasy nie zgłosiły żadnych kodów DTC."),
    ).toBeInTheDocument()
    expect(codeRequests).toEqual([])
  })

  it("shows loading skeletons for fleet, trips and warnings", async () => {
    let resolveVehicles!: (response: Response) => void
    let resolveTrips!: (response: Response) => void
    const pendingVehicles = new Promise<Response>((resolve) => {
      resolveVehicles = resolve
    })
    const pendingTrips = new Promise<Response>((resolve) => {
      resolveTrips = resolve
    })
    server.use(
      http.get(apiUrl("/vehicles"), () => pendingVehicles),
      http.get(apiUrl("/trips"), () => pendingTrips),
    )

    renderWithRouter(testRoutes, { initialEntries: ["/mechanic"] })

    expect(screen.getByText("Wczytywanie pojazdów…")).toBeInTheDocument()
    expect(screen.getByText("Wczytywanie ostatnich tras…")).toBeInTheDocument()
    expect(screen.getByText("Wczytywanie ostrzeżeń DTC…")).toBeInTheDocument()

    await act(async () => {
      resolveVehicles(
        HttpResponse.json({
          items: [],
          total: 0,
          limit: VEHICLES_LIMIT,
          offset: 0,
        } satisfies VehicleList),
      )
      resolveTrips(
        HttpResponse.json({
          items: [],
          total: 0,
          limit: MECHANIC_RECENT_TRIPS_LIMIT,
          offset: 0,
        } satisfies TripList),
      )
    })

    expect(await screen.findByText("Brak pojazdów")).toBeInTheDocument()
    expect(screen.getByText("Brak tras")).toBeInTheDocument()
  })

  it("shows a retryable fleet error and recovers on retry", async () => {
    const user = userEvent.setup()
    let calls = 0
    mockTrips([])
    server.use(
      http.get(apiUrl("/vehicles"), () => {
        calls += 1
        if (calls === 1) {
          return problemResponse(500)
        }
        return HttpResponse.json({
          items: [makeVehicle(7)],
          total: 1,
          limit: VEHICLES_LIMIT,
          offset: 0,
        } satisfies VehicleList)
      }),
    )

    renderWithRouter(testRoutes, { initialEntries: ["/mechanic"] })

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Nie udało się wczytać pojazdów")

    await user.click(screen.getByRole("button", { name: "Spróbuj ponownie" }))

    expect(await screen.findByText("Skoda Octavia")).toBeVisible()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(calls).toBe(2)
  })

  it("shows a retryable trips error and restores trips and warnings on retry", async () => {
    const user = userEvent.setup()
    let calls = 0
    mockVehicles([makeVehicle(7)])
    server.use(
      http.get(apiUrl("/trips"), () => {
        calls += 1
        if (calls === 1) {
          return problemResponse(500)
        }
        return HttpResponse.json({
          items: [makeTrip(11)],
          total: 1,
          limit: MECHANIC_RECENT_TRIPS_LIMIT,
          offset: 0,
        } satisfies TripList)
      }),
    )

    renderWithRouter(testRoutes, { initialEntries: ["/mechanic"] })

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Nie udało się wczytać tras")
    expect(
      screen.queryByRole("heading", { name: "Ostatnie trasy" }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Spróbuj ponownie" }))

    expect(
      await screen.findByRole("heading", { name: "Ostatnie trasy" }),
    ).toBeInTheDocument()
    expect(screen.getByText("Brak ostrzeżeń DTC")).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(calls).toBe(2)
  })
})
