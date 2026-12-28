import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import type { ComponentProps } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type {
  HealthReport,
  TelemetryResponse,
  TelemetrySample,
  Trip,
  TripList,
  User,
  Vehicle,
  VehicleList,
} from "@/api/generated/model"
import {
  formatDateTime,
  formatDuration,
  TELEMETRY_MAX_POINTS,
  TRIPS_PAGE_SIZE,
} from "@/lib/trip-format"
import { routes } from "@/route"
import {
  TEST_API_BASE_URL,
  problemResponse,
  testAccessTokenResponse,
  testMechanicUser,
  testUser,
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import faultTripFixtureRaw from "../../../../data/trips/trip_fault_p0115.json?raw"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

const captured = vi.hoisted(() => ({
  charts: [] as TelemetrySample[][],
}))

vi.mock("recharts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("recharts")>()
  const ActualLineChart = actual.LineChart

  return {
    ...actual,
    LineChart: (props: ComponentProps<typeof actual.LineChart>) => {
      captured.charts.push(props.data as TelemetrySample[])
      return <ActualLineChart {...props} />
    },
  }
})

interface FaultTripFixture {
  device_id: string
  vin: string
  start_time: string
  end_time: string
  dtc_codes: string[]
  telemetry: TelemetrySample[]
}

const faultFixture = JSON.parse(faultTripFixtureRaw) as FaultTripFixture

const FAULT_TRIP_ID = 11
const FAULT_VEHICLE_ID = 7

const faultTrip: Trip = {
  id: FAULT_TRIP_ID,
  device_id: faultFixture.device_id,
  vehicle_id: FAULT_VEHICLE_ID,
  vin: faultFixture.vin,
  start_time: faultFixture.start_time,
  end_time: faultFixture.end_time,
  source: "device",
  dtc_codes: faultFixture.dtc_codes,
  created_at: faultFixture.end_time,
}

const faultVehicle: Vehicle = {
  id: FAULT_VEHICLE_ID,
  vin: faultFixture.vin,
  make: "Volkswagen",
  model: "Touran",
  year: 2006,
  owner_id: testUser.id,
  status: "active",
}

const faultTelemetry: TelemetryResponse = {
  trip_id: FAULT_TRIP_ID,
  total: faultFixture.telemetry.length,
  items: faultFixture.telemetry,
}

const healthReport: HealthReport = {
  id: 1,
  trip_id: FAULT_TRIP_ID,
  score: 55,
  penalties: [
    {
      rule: "coolant_sensor_fault",
      points: 45,
      description: "Skoki temperatury płynu chłodzącego",
    },
  ],
  anomalies: [{ sample_index: 181, score: 0.04 }],
  model_version: "health-rules-v1",
  created_at: "2026-11-02T11:10:00Z",
}

function mockAuthenticatedAs(user: User) {
  server.use(
    http.post(apiUrl("/auth/refresh"), () =>
      HttpResponse.json(testAccessTokenResponse),
    ),
    http.get(apiUrl("/users/me"), () => HttpResponse.json(user)),
  )
}

type Endpoint = "trips" | "vehicles" | "trip" | "telemetry" | "health"

function setupTripFlow({
  health = null,
  onRequest,
}: {
  health?: HealthReport | null
  onRequest?: (endpoint: Endpoint, url: URL) => void
} = {}) {
  server.use(
    http.get(apiUrl("/trips"), ({ request }) => {
      onRequest?.("trips", new URL(request.url))
      return HttpResponse.json({
        items: [faultTrip],
        total: 1,
        limit: TRIPS_PAGE_SIZE,
        offset: 0,
      } satisfies TripList)
    }),
    http.get(apiUrl("/vehicles"), ({ request }) => {
      onRequest?.("vehicles", new URL(request.url))
      return HttpResponse.json({
        items: [faultVehicle],
        total: 1,
        limit: 200,
        offset: 0,
      } satisfies VehicleList)
    }),
    http.get(apiUrl(`/trips/${FAULT_TRIP_ID}`), ({ request }) => {
      onRequest?.("trip", new URL(request.url))
      return HttpResponse.json(faultTrip)
    }),
    http.get(apiUrl(`/trips/${FAULT_TRIP_ID}/telemetry`), ({ request }) => {
      onRequest?.("telemetry", new URL(request.url))
      return HttpResponse.json(faultTelemetry)
    }),
    http.get(apiUrl(`/trips/${FAULT_TRIP_ID}/health`), ({ request }) => {
      onRequest?.("health", new URL(request.url))
      return health ? HttpResponse.json(health) : problemResponse(404)
    }),
  )
}

function getMetadataValue(label: string): string {
  const term = screen.getByText(label, { selector: "dt" })
  const value = term.nextElementSibling
  if (!value) {
    throw new Error(`Missing metadata value for ${label}`)
  }
  return value.textContent ?? ""
}

describe("trips flow", () => {
  beforeEach(() => {
    captured.charts.length = 0
  })

  it("navigates from the driver trip list to details with DTC, unavailable health and P0115 charts", async () => {
    const user = userEvent.setup()
    const requested: Endpoint[] = []
    let tripsUrl: URL | undefined
    let vehiclesUrl: URL | undefined
    let telemetryUrl: URL | undefined

    mockAuthenticatedAs(testUser)
    setupTripFlow({
      health: null,
      onRequest: (endpoint, url) => {
        requested.push(endpoint)
        if (endpoint === "trips") {
          tripsUrl = url
        } else if (endpoint === "vehicles") {
          vehiclesUrl = url
        } else if (endpoint === "telemetry") {
          telemetryUrl = url
        }
      },
    })

    const { router } = renderWithRouter(routes, {
      initialEntries: ["/driver/trips"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Trasy" }),
    ).toBeInTheDocument()

    const detailsLink = await screen.findByRole("link", {
      name: "Szczegóły trasy #11",
    })
    expect(detailsLink).toHaveAttribute("href", "/driver/trips/11")

    const row = detailsLink.closest("tr")
    expect(row).not.toBeNull()
    if (!row) {
      throw new Error("Expected trip table row")
    }
    expect(
      within(row).getByText(formatDateTime(faultTrip.start_time)),
    ).toBeInTheDocument()
    expect(
      within(row).getByText(
        formatDuration(faultTrip.start_time, faultTrip.end_time),
      ),
    ).toBeInTheDocument()
    expect(within(row).getByText(faultFixture.vin)).toBeInTheDocument()
    expect(within(row).getByText("P0115")).toBeInTheDocument()

    await user.click(detailsLink)

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/driver/trips/11")
    })

    expect(
      await screen.findByRole("heading", { name: "Szczegóły trasy" }),
    ).toBeInTheDocument()
    expect(screen.getByText("Metadane trasy")).toBeInTheDocument()
    expect(getMetadataValue("ID trasy")).toBe("#11")
    expect(getMetadataValue("Źródło")).toBe("Urządzenie")
    expect(getMetadataValue("VIN")).toBe(faultFixture.vin)
    expect(getMetadataValue("Urządzenie")).toBe("ESP32")
    expect(getMetadataValue("Czas trwania")).toBe(
      formatDuration(faultTrip.start_time, faultTrip.end_time),
    )

    expect(screen.getByRole("link", { name: "P0115" })).toHaveAttribute(
      "href",
      "/driver/dtc/P0115",
    )
    expect(
      screen.getByRole("link", { name: "Wróć do listy tras" }),
    ).toHaveAttribute("href", "/driver/trips")

    expect(
      await screen.findByRole("heading", { name: "Analiza niedostępna" }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/raport zdrowia tej trasy nie jest jeszcze dostępny/i),
    ).toBeInTheDocument()

    expect(
      await screen.findByRole("heading", { name: "Telemetria" }),
    ).toBeInTheDocument()

    const expectedCharts = [
      ["Obroty silnika", "obr./min"],
      ["Prędkość", "km/h"],
      ["Temperatura płynu chłodzącego", "°C"],
      ["Obciążenie silnika", "%"],
    ] as const

    for (const [title, unit] of expectedCharts) {
      const heading = await screen.findByRole("heading", { name: title })
      const figure = heading.closest("figure")
      expect(figure).not.toBeNull()
      if (!figure) {
        throw new Error(`Expected figure for ${title}`)
      }
      expect(within(figure).getByText(unit)).toBeInTheDocument()
      expect(
        within(figure).getByRole("img", { name: `${title} (${unit})` }),
      ).toBeInTheDocument()
    }

    await waitFor(() => {
      expect(captured.charts).toHaveLength(4)
    })
    for (const data of captured.charts) {
      expect(data).toEqual(faultFixture.telemetry)
      expect(data.some((sample) => sample.coolant_temp === -40)).toBe(true)
      expect(data.some((sample) => sample.coolant_temp === 125)).toBe(true)
      expect(data[181]?.coolant_temp).toBe(-40)
      expect(data[188]?.coolant_temp).toBe(125)
    }

    expect(tripsUrl?.searchParams.get("limit")).toBe(String(TRIPS_PAGE_SIZE))
    expect(tripsUrl?.searchParams.get("offset")).toBe("0")
    expect(vehiclesUrl?.searchParams.get("limit")).toBe("200")
    expect(telemetryUrl?.searchParams.get("max_points")).toBe(
      String(TELEMETRY_MAX_POINTS),
    )
    expect(requested).toEqual(
      expect.arrayContaining([
        "trips",
        "vehicles",
        "trip",
        "telemetry",
        "health",
      ]),
    )

    await waitFor(() => {
      expect(screen.queryAllByRole("status")).toHaveLength(0)
    })
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("supports the mechanic flow with role-scoped links and a health report", async () => {
    const user = userEvent.setup()

    mockAuthenticatedAs(testMechanicUser)
    setupTripFlow({ health: healthReport })

    const { router } = renderWithRouter(routes, {
      initialEntries: ["/mechanic/trips"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Trasy" }),
    ).toBeInTheDocument()

    const detailsLink = await screen.findByRole("link", {
      name: "Szczegóły trasy #11",
    })
    expect(detailsLink).toHaveAttribute("href", "/mechanic/trips/11")

    await user.click(detailsLink)

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/mechanic/trips/11")
    })

    expect(
      await screen.findByRole("link", { name: "P0115" }),
    ).toHaveAttribute("href", "/mechanic/dtc/P0115")
    expect(
      screen.getByRole("link", { name: "Wróć do listy tras" }),
    ).toHaveAttribute("href", "/mechanic/trips")

    expect(await screen.findByText("55/100")).toBeInTheDocument()
    expect(screen.getByText("Wymaga uwagi")).toBeInTheDocument()
    expect(screen.getByText("Skoki temperatury płynu chłodzącego")).toBeInTheDocument()
    expect(screen.getByText("coolant_sensor_fault")).toBeInTheDocument()

    expect(
      await screen.findByRole("img", {
        name: "Temperatura płynu chłodzącego (°C)",
      }),
    ).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.queryAllByRole("status")).toHaveLength(0)
    })
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })
})
