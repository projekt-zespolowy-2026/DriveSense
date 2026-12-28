import { act, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type {
  HealthReport,
  TelemetryResponse,
  Trip,
} from "@/api/generated/model"
import {
  formatDateTime,
  formatDuration,
} from "@/lib/trip-format"
import { TEST_API_BASE_URL, problemResponse } from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import { TripDetailsPage } from "./trip-details-page"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

const testRoutes = [
  { path: "/driver/trips/:tripId", element: <TripDetailsPage role="driver" /> },
  {
    path: "/mechanic/trips/:tripId",
    element: <TripDetailsPage role="mechanic" />,
  },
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

const testHealthReport: HealthReport = {
  id: 1,
  trip_id: 11,
  score: 92,
  penalties: [],
  anomalies: [],
  model_version: "v1",
  created_at: "2026-12-01T10:30:00Z",
}

type Endpoint = "trip" | "telemetry" | "health"

interface TripMockOptions {
  tripId?: string | number
  trip?: Trip
  tripHandler?: () => Response | Promise<Response>
  telemetry?: TelemetryResponse
  health?: HealthReport | null
  onRequest?: (endpoint: Endpoint) => void
}

function setupTripMocks({
  tripId: explicitTripId,
  trip,
  tripHandler,
  telemetry,
  health = null,
  onRequest,
}: TripMockOptions = {}) {
  const numericId =
    trip?.id ??
    (typeof explicitTripId === "number" ? explicitTripId : 11)
  const tripId = explicitTripId ?? numericId
  const resolvedTrip = trip ?? makeTrip(numericId)
  const resolvedTelemetry: TelemetryResponse = telemetry ?? {
    trip_id: resolvedTrip.id,
    total: 0,
    items: [],
  }

  server.use(
    http.get(apiUrl(`/trips/${tripId}`), () => {
      onRequest?.("trip")
      return tripHandler ? tripHandler() : HttpResponse.json(resolvedTrip)
    }),
    http.get(apiUrl(`/trips/${tripId}/telemetry`), () => {
      onRequest?.("telemetry")
      return HttpResponse.json(resolvedTelemetry)
    }),
    http.get(apiUrl(`/trips/${tripId}/health`), () => {
      onRequest?.("health")
      return health
        ? HttpResponse.json(health)
        : problemResponse(404)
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

describe("TripDetailsPage", () => {
  it("renders metadata, formatted times, source, VIN, device and DTC links", async () => {
    const trip = makeTrip(11, {
      device_id: "esp32-17",
      vehicle_id: 7,
      vin: "WAUZZZ8V0JA123456",
      source: "device",
      dtc_codes: ["P0420", "P0300"],
      start_time: "2026-12-01T10:00:00Z",
      end_time: "2026-12-01T10:25:00Z",
      created_at: "2026-12-01T10:25:00Z",
    })
    setupTripMocks({ trip, health: testHealthReport })

    renderWithRouter(testRoutes, {
      initialEntries: ["/driver/trips/11"],
    })

    expect(
      await screen.findByRole("heading", { name: "Szczegóły trasy" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("WAUZZZ8V0JA123456")).toBeInTheDocument()

    expect(getMetadataValue("ID trasy")).toBe("#11")
    expect(getMetadataValue("Źródło")).toBe("Urządzenie")
    expect(getMetadataValue("Rozpoczęcie")).toBe(
      formatDateTime("2026-12-01T10:00:00Z"),
    )
    expect(getMetadataValue("Zakończenie")).toBe(
      formatDateTime("2026-12-01T10:25:00Z"),
    )
    expect(getMetadataValue("Czas trwania")).toBe(
      formatDuration("2026-12-01T10:00:00Z", "2026-12-01T10:25:00Z"),
    )
    expect(getMetadataValue("VIN")).toBe("WAUZZZ8V0JA123456")
    expect(getMetadataValue("Pojazd")).toBe("Pojazd #7")
    expect(getMetadataValue("Urządzenie")).toBe("esp32-17")
    expect(getMetadataValue("Utworzono")).toBe(
      formatDateTime("2026-12-01T10:25:00Z"),
    )

    expect(screen.getByRole("link", { name: "P0420" })).toHaveAttribute(
      "href",
      "/driver/dtc/P0420",
    )
    expect(screen.getByRole("link", { name: "P0300" })).toHaveAttribute(
      "href",
      "/driver/dtc/P0300",
    )
    expect(screen.getByRole("link", { name: "Wróć do listy tras" })).toHaveAttribute(
      "href",
      "/driver/trips",
    )
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("links mechanic DTC codes and the back link to mechanic routes", async () => {
    setupTripMocks({
      trip: makeTrip(5, { dtc_codes: ["P0420"] }),
    })

    renderWithRouter(testRoutes, {
      initialEntries: ["/mechanic/trips/5"],
    })

    expect(
      await screen.findByRole("link", { name: "P0420" }),
    ).toHaveAttribute("href", "/mechanic/dtc/P0420")
    expect(
      screen.getByRole("link", { name: "Wróć do listy tras" }),
    ).toHaveAttribute("href", "/mechanic/trips")
  })

  it("shows the empty DTC state and fallbacks for missing VIN and vehicle", async () => {
    setupTripMocks({
      trip: makeTrip(12, {
        device_id: "import-1",
        vehicle_id: null,
        vin: null,
        source: "import_csv",
        dtc_codes: [],
        start_time: "2026-11-30T08:15:00Z",
        end_time: "2026-11-30T08:15:45Z",
      }),
    })

    renderWithRouter(testRoutes, {
      initialEntries: ["/driver/trips/12"],
    })

    expect(await screen.findByText("Brak kodów DTC")).toBeInTheDocument()
    expect(getMetadataValue("Źródło")).toBe("Import CSV")
    expect(getMetadataValue("Czas trwania")).toBe(
      formatDuration("2026-11-30T08:15:00Z", "2026-11-30T08:15:45Z"),
    )
    expect(getMetadataValue("VIN")).toBe("—")
    expect(getMetadataValue("Pojazd")).toBe("—")
    expect(
      screen.getByRole("link", { name: "Wróć do listy tras" }),
    ).toHaveAttribute("href", "/driver/trips")
  })

  it.each([
    ["driver", "/driver/trips/99", "/driver/trips"],
    ["mechanic", "/mechanic/trips/99", "/mechanic/trips"],
  ] as const)(
    "shows the not-found view for a missing or foreign trip on the %s route",
    async (_role, initialEntry, tripsPath) => {
      setupTripMocks({
        tripId: 99,
        tripHandler: () => problemResponse(404),
      })

      renderWithRouter(testRoutes, { initialEntries: [initialEntry] })

      expect(
        await screen.findByRole("heading", { name: "Nie znaleziono trasy" }),
      ).toBeInTheDocument()
      expect(
        screen.getByText(
          "Trasa o podanym identyfikatorze nie istnieje lub nie masz do niej dostępu.",
        ),
      ).toBeInTheDocument()
      expect(
        screen.getByRole("link", { name: "Wróć do listy tras" }),
      ).toHaveAttribute("href", tripsPath)
      expect(
        screen.queryByRole("heading", { name: "Szczegóły trasy" }),
      ).not.toBeInTheDocument()
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
      expect(
        screen.queryByRole("button", { name: "Spróbuj ponownie" }),
      ).not.toBeInTheDocument()
    },
  )

  it.each(["abc", "0", "-1", "1.5", "01"])(
    "shows the not-found view without fetching for malformed trip id %s",
    async (tripId) => {
      let requestCount = 0
      setupTripMocks({
        tripId,
        onRequest: () => {
          requestCount += 1
        },
      })

      renderWithRouter(testRoutes, {
        initialEntries: [`/driver/trips/${tripId}`],
      })

      expect(
        await screen.findByRole("heading", { name: "Nie znaleziono trasy" }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole("link", { name: "Wróć do listy tras" }),
      ).toHaveAttribute("href", "/driver/trips")
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
      expect(requestCount).toBe(0)
    },
  )

  it("shows a retryable alert for non-404 errors and recovers after retrying", async () => {
    const user = userEvent.setup()
    let tripCalls = 0
    setupTripMocks({
      tripId: 11,
      tripHandler: () => {
        tripCalls += 1
        return tripCalls === 1
          ? problemResponse(500)
          : HttpResponse.json(makeTrip(11, { dtc_codes: ["P0420"] }))
      },
    })

    renderWithRouter(testRoutes, {
      initialEntries: ["/driver/trips/11"],
    })

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nie udało się wczytać trasy",
    )
    expect(
      screen.getByRole("link", { name: "Wróć do listy tras" }),
    ).toHaveAttribute("href", "/driver/trips")
    expect(
      screen.queryByRole("heading", { name: "Nie znaleziono trasy" }),
    ).not.toBeInTheDocument()

    await user.click(
      screen.getByRole("button", { name: "Spróbuj ponownie" }),
    )

    expect(
      await screen.findByRole("link", { name: "P0420" }),
    ).toHaveAttribute("href", "/driver/dtc/P0420")
    expect(tripCalls).toBe(2)
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("shows a loading skeleton while details are pending", async () => {
    let resolveTrip!: (response: Response) => void
    const pendingTrip = new Promise<Response>((resolve) => {
      resolveTrip = resolve
    })
    setupTripMocks({
      tripId: 11,
      tripHandler: () => pendingTrip,
    })

    renderWithRouter(testRoutes, {
      initialEntries: ["/driver/trips/11"],
    })

    expect(
      screen.getByText("Wczytywanie szczegółów trasy…"),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("heading", { name: "Szczegóły trasy" }),
    ).toBeInTheDocument()

    await act(async () => {
      resolveTrip(HttpResponse.json(makeTrip(11)))
    })

    expect(await screen.findByText("WAUZZZ8V0JA123456")).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryAllByRole("status")).toHaveLength(0)
    })
  })
})
