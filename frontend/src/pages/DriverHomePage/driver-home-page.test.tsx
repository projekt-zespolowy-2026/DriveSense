import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type {
  DtcCode,
  HealthReport,
  Trip,
  TripList,
  Vehicle,
  VehicleList,
} from "@/api/generated/model"
import {
  DRIVER_RECENT_TRIPS_LIMIT,
  formatDateTime,
  formatDuration,
} from "@/lib/trip-format"
import { VEHICLES_LIMIT } from "@/lib/vehicle-format"
import { TEST_API_BASE_URL, problemResponse } from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import { DriverHomePage } from "./driver-home-page"

import faultTripFixtureRaw from "../../../../data/trips/trip_fault_p0115.json?raw"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

const testRoutes = [{ path: "/driver", element: <DriverHomePage /> }]

interface FaultTripFixture {
  device_id: string
  vin: string
  start_time: string
  end_time: string
  dtc_codes: string[]
}

const faultFixture = JSON.parse(faultTripFixtureRaw) as FaultTripFixture

const dtcEntries: Record<string, DtcCode> = {
  P0115: {
    code: "P0115",
    description_pl:
      "Usterka obwodu czujnika temperatury cieczy chłodzącej silnika",
    severity: "moderate",
    driver_advice:
      "Możesz ostrożnie dojechać do serwisu, ale wskaźnik temperatury może pokazywać błędne wartości.",
  },
  P0128: {
    code: "P0128",
    description_pl:
      "Temperatura cieczy chłodzącej poniżej temperatury regulacji termostatu",
    severity: "info",
    driver_advice: "Silnik nagrzewa się wolniej, niż powinien.",
  },
  P0300: {
    code: "P0300",
    description_pl: "Wykryto wypadanie zapłonu w losowych lub kilku cylindrach",
    severity: "critical",
    driver_advice: "Silnik pracuje nierówno. Zatrzymaj się w bezpiecznym miejscu.",
  },
  P0420: {
    code: "P0420",
    description_pl: "Sprawność katalizatora poniżej progu",
    severity: "moderate",
    driver_advice: "Jazda jest możliwa, ale umów wizytę w serwisie.",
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

function makeHealthReport(
  tripId: number,
  overrides: Partial<HealthReport> = {},
): HealthReport {
  return {
    id: 1,
    trip_id: tripId,
    score: 92,
    penalties: [],
    anomalies: [],
    model_version: "health-rules-v1",
    created_at: "2026-12-01T10:30:00Z",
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
        limit: DRIVER_RECENT_TRIPS_LIMIT,
        offset: 0,
      } satisfies TripList)
    }),
  )
}

function mockHealthReports(
  reports: Record<number, HealthReport | null>,
  onRequest?: (tripId: number) => void,
) {
  server.use(
    http.get(`${TEST_API_BASE_URL}/trips/:tripId/health`, ({ params }) => {
      const tripId = Number(params.tripId)
      onRequest?.(tripId)
      const report = reports[tripId]
      return report ? HttpResponse.json(report) : problemResponse(404)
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

describe("DriverHomePage", () => {
  it("renders own vehicle cards with status and filtered trips links", async () => {
    mockVehicles([
      makeVehicle(7),
      makeVehicle(8, {
        make: "Volkswagen",
        model: "Touran",
        year: 2006,
        vin: "WVGZZZ1TZ6W121203",
        status: "inactive",
      }),
    ])
    mockTrips([])

    renderWithRouter(testRoutes, { initialEntries: ["/driver"] })

    expect(
      await screen.findByRole("heading", { name: "Pojazdy" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("Skoda Octavia")).toBeInTheDocument()
    expect(screen.getByText("Volkswagen Touran")).toBeInTheDocument()
    expect(screen.getByText("Rok 2021")).toBeInTheDocument()
    expect(screen.getByText("Rok 2006")).toBeInTheDocument()
    expect(screen.getByText("WAUZZZ8V0JA123456")).toBeInTheDocument()
    expect(screen.getByText("WVGZZZ1TZ6W121203")).toBeInTheDocument()
    expect(screen.getByText("Aktywny")).toBeInTheDocument()
    expect(screen.getByText("Nieaktywny")).toBeInTheDocument()

    const skodaTripsLink = screen.getByRole("link", {
      name: "Trasy pojazdu: Skoda Octavia (WAUZZZ8V0JA123456)",
    })
    expect(skodaTripsLink).toHaveAttribute(
      "href",
      "/driver/trips?vehicle_id=7",
    )
    expect(
      screen.getByRole("link", {
        name: "Trasy pojazdu: Volkswagen Touran (WVGZZZ1TZ6W121203)",
      }),
    ).toHaveAttribute("href", "/driver/trips?vehicle_id=8")
  })

  it("renders recent trips with formatted details, DTC badges and links", async () => {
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
    mockVehicles([makeVehicle(7)], (url) => vehicleRequests.push(url))
    mockTrips(trips, (url) => tripRequests.push(url))
    mockHealthReports({ 11: null, 10: null })
    mockDtcEntries({ P0115: dtcEntries.P0115 })

    renderWithRouter(testRoutes, { initialEntries: ["/driver"] })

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
      screen.getAllByText("P0115").length,
    ).toBeGreaterThanOrEqual(1)
    expect(
      screen.getByRole("link", { name: "Szczegóły trasy #11" }),
    ).toHaveAttribute("href", "/driver/trips/11")
    expect(
      screen.getByRole("link", { name: "Szczegóły trasy #10" }),
    ).toHaveAttribute("href", "/driver/trips/10")
    expect(
      screen.getByRole("link", { name: "Zobacz wszystkie trasy" }),
    ).toHaveAttribute("href", "/driver/trips")

    expect(vehicleRequests[0]?.searchParams.get("limit")).toBe(
      String(VEHICLES_LIMIT),
    )
    expect(tripRequests[0]?.searchParams.get("limit")).toBe(
      String(DRIVER_RECENT_TRIPS_LIMIT),
    )
  })

  it("renders the latest trip Health Score with context link", async () => {
    const healthRequests: number[] = []
    mockVehicles([makeVehicle(7)])
    mockTrips([
      makeTrip(11, { start_time: "2026-12-02T10:00:00Z" }),
      makeTrip(10, { start_time: "2026-12-01T09:00:00Z" }),
    ])
    mockHealthReports(
      { 11: makeHealthReport(11, { score: 88 }) },
      (tripId) => healthRequests.push(tripId),
    )

    renderWithRouter(testRoutes, { initialEntries: ["/driver"] })

    expect(await screen.findByText("88/100")).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "#11" }),
    ).toHaveAttribute("href", "/driver/trips/11")
    expect(
      screen.getByRole("link", { name: "#11" }).parentElement,
    ).toHaveTextContent(
      `Ostatni znany wynik dla trasy #11 · ${formatDateTime(
        "2026-12-02T10:00:00Z",
      )}`,
    )

    await waitFor(() => {
      expect(healthRequests).toEqual([11])
    })
  })

  it("treats a missing health report as unavailable without an error alert", async () => {
    mockVehicles([makeVehicle(7)])
    mockTrips([makeTrip(11)])
    mockHealthReports({ 11: null })

    renderWithRouter(testRoutes, { initialEntries: ["/driver"] })

    expect(
      await screen.findByRole("heading", { name: "Analiza niedostępna" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Spróbuj ponownie" }),
    ).not.toBeInTheDocument()
  })

  it("shows explicit empty states without extra health or DTC requests", async () => {
    const healthRequests: number[] = []
    mockVehicles([])
    mockTrips([])
    mockHealthReports({}, (tripId) => healthRequests.push(tripId))

    renderWithRouter(testRoutes, { initialEntries: ["/driver"] })

    expect(await screen.findByText("Brak pojazdów")).toBeInTheDocument()
    expect(screen.getByText("Brak tras")).toBeInTheDocument()
    expect(
      screen.getByText(
        "Brak tras, dla których można wyświetlić raport zdrowia.",
      ),
    ).toBeInTheDocument()
    expect(healthRequests).toEqual([])
  })

  it("shows loading skeletons for vehicles, trips and Health Score", async () => {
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

    renderWithRouter(testRoutes, { initialEntries: ["/driver"] })

    expect(screen.getByText("Wczytywanie pojazdów…")).toBeInTheDocument()
    expect(screen.getByText("Wczytywanie ostatnich tras…")).toBeInTheDocument()
    expect(screen.getByText("Wczytywanie Health Score…")).toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Analiza niedostępna" }),
    ).not.toBeInTheDocument()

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
          limit: DRIVER_RECENT_TRIPS_LIMIT,
          offset: 0,
        } satisfies TripList),
      )
    })

    expect(await screen.findByText("Brak pojazdów")).toBeInTheDocument()
    expect(screen.getByText("Brak tras")).toBeInTheDocument()
  })

  it("renders P0115 from the fault trip as a warning with driver advice", async () => {
    const faultTrip = makeTrip(11, {
      vehicle_id: 7,
      vin: faultFixture.vin,
      start_time: faultFixture.start_time,
      end_time: faultFixture.end_time,
      dtc_codes: faultFixture.dtc_codes,
    })
    const faultVehicle = makeVehicle(7, {
      vin: faultFixture.vin,
      make: "Volkswagen",
      model: "Touran",
      year: 2006,
    })
    mockVehicles([faultVehicle])
    mockTrips([faultTrip])
    mockHealthReports({ 11: null })
    mockDtcEntries({ P0115: dtcEntries.P0115 })

    renderWithRouter(testRoutes, { initialEntries: ["/driver"] })

    expect(
      await screen.findByRole("heading", { name: "Ostrzeżenia DTC" }),
    ).toBeInTheDocument()
    const warningList = await screen.findByRole("list", {
      name: "Ostrzeżenia DTC trasy #11",
    })
    expect(
      within(warningList).getByRole("link", { name: "P0115" }),
    ).toHaveAttribute("href", "/driver/dtc/P0115")
    expect(
      within(warningList).getByText("Umiarkowany"),
    ).toBeInTheDocument()
    expect(
      within(warningList).getByText(dtcEntries.P0115.description_pl),
    ).toBeInTheDocument()
    expect(
      within(warningList).getByText(dtcEntries.P0115.driver_advice),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Trasa #11" }),
    ).toHaveAttribute("href", "/driver/trips/11")
  })

  it("groups warnings by trip, sorts by severity and reuses code metadata", async () => {
    const codeRequests: string[] = []
    mockVehicles([makeVehicle(7)])
    mockTrips([
      makeTrip(12, {
        start_time: "2026-12-02T10:00:00Z",
        dtc_codes: ["P0420", "P0128", "P0115", "P0300"],
      }),
      makeTrip(11, {
        start_time: "2026-12-01T10:00:00Z",
        dtc_codes: ["P0115"],
      }),
    ])
    mockHealthReports({ 12: null })
    mockDtcEntries(dtcEntries, (code) => codeRequests.push(code))

    renderWithRouter(testRoutes, { initialEntries: ["/driver"] })

    const trip12List = await screen.findByRole("list", {
      name: "Ostrzeżenia DTC trasy #12",
    })
    await within(trip12List).findByText(dtcEntries.P0300.description_pl)

    expect(
      within(trip12List)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["P0300", "P0115", "P0420", "P0128"])

    const trip11List = screen.getByRole("list", {
      name: "Ostrzeżenia DTC trasy #11",
    })
    expect(
      within(trip11List).getByRole("link", { name: "P0115" }),
    ).toBeInTheDocument()
    expect(
      codeRequests.filter((code) => code === "P0115"),
    ).toHaveLength(1)
  })

  it("keeps the code link and allows retrying when DTC metadata fails", async () => {
    const user = userEvent.setup()
    let calls = 0
    mockVehicles([makeVehicle(7)])
    mockTrips([makeTrip(11, { dtc_codes: ["P0115"] })])
    mockHealthReports({ 11: null })
    server.use(
      http.get(apiUrl("/dtc/P0115"), () => {
        calls += 1
        return calls === 1
          ? problemResponse(500)
          : HttpResponse.json(dtcEntries.P0115)
      }),
    )

    renderWithRouter(testRoutes, { initialEntries: ["/driver"] })

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Nie udało się wczytać opisu kodu.")
    expect(screen.getByRole("link", { name: "P0115" })).toHaveAttribute(
      "href",
      "/driver/dtc/P0115",
    )

    await user.click(
      screen.getByRole("button", { name: "Spróbuj ponownie" }),
    )

    expect(
      await screen.findByText(dtcEntries.P0115.driver_advice),
    ).toBeVisible()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(calls).toBe(2)
  })

  it("shows the no-warnings empty state without requesting DTC metadata", async () => {
    const codeRequests: string[] = []
    mockVehicles([makeVehicle(7)])
    mockTrips([makeTrip(11)])
    mockHealthReports({ 11: null })
    mockDtcEntries(dtcEntries, (code) => codeRequests.push(code))

    renderWithRouter(testRoutes, { initialEntries: ["/driver"] })

    expect(await screen.findByText("Brak ostrzeżeń DTC")).toBeInTheDocument()
    expect(
      screen.getByText("Ostatnie trasy nie zgłosiły żadnych kodów DTC."),
    ).toBeInTheDocument()
    expect(codeRequests).toEqual([])
  })

  it("shows DTC metadata loading and warning skeletons", async () => {
    let resolveDtc!: (response: Response) => void
    const pendingDtc = new Promise<Response>((resolve) => {
      resolveDtc = resolve
    })
    mockVehicles([makeVehicle(7)])
    mockTrips([makeTrip(11, { dtc_codes: ["P0115"] })])
    mockHealthReports({ 11: null })
    server.use(http.get(apiUrl("/dtc/P0115"), () => pendingDtc))

    renderWithRouter(testRoutes, { initialEntries: ["/driver"] })

    expect(
      await screen.findByText("Wczytywanie opisu kodu P0115…"),
    ).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "P0115" })).toBeInTheDocument()

    await act(async () => {
      resolveDtc(HttpResponse.json(dtcEntries.P0115))
    })

    expect(
      await screen.findByText(dtcEntries.P0115.driver_advice),
    ).toBeVisible()
  })
})
