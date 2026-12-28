import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type { Trip, TripIngestResult, User } from "@/api/generated/model"
import { routes } from "@/route"
import {
  problemResponse,
  TEST_API_BASE_URL,
  testAccessTokenResponse,
  testAdminUser,
  testMechanicUser,
  validationResponse,
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import healthyJsonRaw from "../../../../data/trips/trip_healthy.json?raw"
import exampleCsvRaw from "../../../../data/trips/trip_fault_p0115.example.csv?raw"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

function mockAuthenticatedAs(user: User) {
  server.use(
    http.post(apiUrl("/auth/refresh"), () =>
      HttpResponse.json(testAccessTokenResponse),
    ),
    http.get(apiUrl("/users/me"), () => HttpResponse.json(user)),
  )
}

function makeTrip(id: number, source: Trip["source"]): Trip {
  return {
    id,
    device_id: "ESP32",
    vehicle_id: 7,
    vin: "WVGZZZ1TZ6W121203",
    start_time: "2026-11-01T11:00:00Z",
    end_time: "2026-11-01T11:05:00Z",
    source,
    dtc_codes: [],
    created_at: "2026-11-01T11:05:00Z",
  }
}

function mockTripDetails(trip: Trip) {
  server.use(
    http.get(apiUrl(`/trips/${trip.id}`), () => HttpResponse.json(trip)),
    http.get(apiUrl(`/trips/${trip.id}/telemetry`), () =>
      HttpResponse.json({ trip_id: trip.id, total: 0, items: [] }),
    ),
    http.get(apiUrl(`/trips/${trip.id}/health`), () => problemResponse(404)),
  )
}

async function uploadAndSubmit(
  user: ReturnType<typeof userEvent.setup>,
  fileName: string,
  content: string,
  type: string,
) {
  const input = screen.getByLabelText("Plik z trasą (JSON lub CSV)")
  await user.upload(input, new File([content], fileName, { type }))
  await user.click(screen.getByRole("button", { name: "Importuj trasę" }))
}

describe("trip import flow", () => {
  it("imports the JSON fixture, sends raw content and navigates to the trip", async () => {
    const user = userEvent.setup()
    mockAuthenticatedAs(testMechanicUser)
    const trip = makeTrip(101, "import_json")
    mockTripDetails(trip)
    let received: { contentType: string | null; body: string } | null = null
    server.use(
      http.post(apiUrl("/trips/import"), async ({ request }) => {
        received = {
          contentType: request.headers.get("Content-Type"),
          body: await request.text(),
        }
        return HttpResponse.json(
          { trip, duplicate: false } satisfies TripIngestResult,
          { status: 201 },
        )
      }),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/mechanic/import"],
      withAuth: true,
    })

    await screen.findByRole("heading", { name: "Importer tras" })
    await uploadAndSubmit(
      user,
      "trip_healthy.json",
      healthyJsonRaw,
      "application/json",
    )

    expect(
      await screen.findByRole("heading", { name: "Szczegóły trasy" }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/mechanic/trips/101")
    expect(received).toEqual({
      contentType: "application/json",
      body: healthyJsonRaw,
    })
    expect(await screen.findByText("Trasa zaimportowana")).toBeInTheDocument()
  })

  it("imports the CSV fixture with text/csv and navigates to the trip", async () => {
    const user = userEvent.setup()
    mockAuthenticatedAs(testMechanicUser)
    const trip = makeTrip(102, "import_csv")
    mockTripDetails(trip)
    let received: { contentType: string | null; body: string } | null = null
    server.use(
      http.post(apiUrl("/trips/import"), async ({ request }) => {
        received = {
          contentType: request.headers.get("Content-Type"),
          body: await request.text(),
        }
        return HttpResponse.json(
          { trip, duplicate: false } satisfies TripIngestResult,
          { status: 201 },
        )
      }),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/mechanic/import"],
      withAuth: true,
    })

    await screen.findByRole("heading", { name: "Importer tras" })
    await uploadAndSubmit(
      user,
      "trip_fault_p0115.example.csv",
      exampleCsvRaw,
      "text/csv",
    )

    expect(
      await screen.findByRole("heading", { name: "Szczegóły trasy" }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/mechanic/trips/102")
    expect(received).toEqual({ contentType: "text/csv", body: exampleCsvRaw })
  })

  it("lets an admin import and navigates to the admin trip details route", async () => {
    const user = userEvent.setup()
    mockAuthenticatedAs(testAdminUser)
    const trip = makeTrip(202, "import_json")
    mockTripDetails(trip)
    server.use(
      http.post(apiUrl("/trips/import"), () =>
        HttpResponse.json(
          { trip, duplicate: false } satisfies TripIngestResult,
          { status: 201 },
        ),
      ),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/admin/import"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Importer tras" }),
    ).toBeInTheDocument()
    await uploadAndSubmit(
      user,
      "trip_healthy.json",
      healthyJsonRaw,
      "application/json",
    )

    expect(
      await screen.findByRole("heading", { name: "Szczegóły trasy" }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/admin/trips/202")
    expect(
      screen.getByRole("link", { name: "Wróć do panelu administratora" }),
    ).toHaveAttribute("href", "/admin")
  })

  it("shows a clear duplicate message and navigates to the existing trip", async () => {
    const user = userEvent.setup()
    mockAuthenticatedAs(testMechanicUser)
    const trip = makeTrip(101, "import_json")
    mockTripDetails(trip)
    server.use(
      http.post(apiUrl("/trips/import"), () =>
        HttpResponse.json(
          { trip, duplicate: true } satisfies TripIngestResult,
          { status: 200 },
        ),
      ),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/mechanic/import"],
      withAuth: true,
    })

    await screen.findByRole("heading", { name: "Importer tras" })
    await uploadAndSubmit(
      user,
      "trip_healthy.json",
      healthyJsonRaw,
      "application/json",
    )

    expect(await screen.findByText("Trasa już istnieje")).toBeInTheDocument()
    expect(
      screen.getByText(/została wcześniej zaimportowana.*#101/),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole("heading", { name: "Szczegóły trasy" }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/mechanic/trips/101")
  })

  it("shows Problem.errors fields and messages on 422 and keeps the file", async () => {
    const user = userEvent.setup()
    mockAuthenticatedAs(testMechanicUser)
    server.use(
      http.post(apiUrl("/trips/import"), () =>
        validationResponse([
          {
            field: "telemetry[0].load",
            code: "less_than_equal",
            message: "Input should be less than or equal to 100.",
          },
          {
            field: "device_id",
            code: "unknown_device",
            message: "Device NOPE is not registered.",
          },
        ]),
      ),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/mechanic/import"],
      withAuth: true,
    })

    await screen.findByRole("heading", { name: "Importer tras" })
    await uploadAndSubmit(
      user,
      "trip_healthy.json",
      healthyJsonRaw,
      "application/json",
    )

    expect(
      await screen.findByText("Plik zawiera nieprawidłowe dane"),
    ).toBeInTheDocument()
    expect(screen.getByText("telemetry[0].load")).toBeInTheDocument()
    expect(
      screen.getByText(/Input should be less than or equal to 100\./),
    ).toBeInTheDocument()
    expect(screen.getByText("device_id")).toBeInTheDocument()
    expect(
      screen.getByText(/Device NOPE is not registered\./),
    ).toBeInTheDocument()
    expect(screen.getByText("trip_healthy.json")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Importuj trasę" }),
    ).toBeEnabled()
    expect(router.state.location.pathname).toBe("/mechanic/import")
  })

  it("maps 415 to a clear unsupported-type message", async () => {
    const user = userEvent.setup()
    mockAuthenticatedAs(testMechanicUser)
    server.use(
      http.post(apiUrl("/trips/import"), () => problemResponse(415)),
    )
    renderWithRouter(routes, {
      initialEntries: ["/mechanic/import"],
      withAuth: true,
    })

    await screen.findByRole("heading", { name: "Importer tras" })
    await uploadAndSubmit(
      user,
      "trip_healthy.json",
      healthyJsonRaw,
      "application/json",
    )

    expect(
      await screen.findByText("Nieobsługiwany typ pliku"),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        "Dozwolone są pliki JSON (application/json) i CSV (text/csv).",
      ),
    ).toBeInTheDocument()
  })

  it("disables submission while importing and navigates after success", async () => {
    const user = userEvent.setup()
    mockAuthenticatedAs(testMechanicUser)
    const trip = makeTrip(103, "import_json")
    mockTripDetails(trip)
    let resolveRequest!: (response: Response) => void
    const gate = new Promise<Response>((resolve) => {
      resolveRequest = resolve
    })
    server.use(http.post(apiUrl("/trips/import"), () => gate))
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/mechanic/import"],
      withAuth: true,
    })

    await screen.findByRole("heading", { name: "Importer tras" })
    await uploadAndSubmit(
      user,
      "trip_healthy.json",
      healthyJsonRaw,
      "application/json",
    )

    const pendingButton = await screen.findByRole("button", {
      name: "Importowanie…",
    })
    expect(pendingButton).toBeDisabled()

    resolveRequest(
      HttpResponse.json(
        { trip, duplicate: false } satisfies TripIngestResult,
        { status: 201 },
      ),
    )

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/mechanic/trips/103")
    })
  })
})
