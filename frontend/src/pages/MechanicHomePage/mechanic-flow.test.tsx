import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type {
  DtcCode,
  Trip,
  TripList,
  User,
  Vehicle,
  VehicleList,
} from "@/api/generated/model"
import { routes } from "@/route"
import { MECHANIC_RECENT_TRIPS_LIMIT } from "@/lib/trip-format"
import { VEHICLES_LIMIT } from "@/lib/vehicle-format"
import {
  TEST_API_BASE_URL,
  testAccessTokenResponse,
  testMechanicUser,
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

const vehicle: Vehicle = {
  id: 7,
  vin: "WVGZZZ1TZ6W121203",
  make: "Volkswagen",
  model: "Touran",
  year: 2006,
  owner_id: 17,
  status: "active",
}

const trip: Trip = {
  id: 11,
  device_id: "ESP32",
  vehicle_id: 7,
  vin: vehicle.vin,
  start_time: "2026-12-02T10:00:00Z",
  end_time: "2026-12-02T10:25:00Z",
  source: "device",
  dtc_codes: ["P0115"],
  created_at: "2026-12-02T10:25:00Z",
}

const p0115Entry: DtcCode = {
  code: "P0115",
  description_pl:
    "Usterka obwodu czujnika temperatury cieczy chłodzącej silnika",
  severity: "moderate",
  driver_advice:
    "Możesz ostrożnie dojechać do serwisu, ale wskaźnik temperatury może pokazywać błędne wartości.",
  mechanic_advice: "Sprawdź czujnik ECT oraz wiązkę.",
}

function mockAuthenticatedAs(user: User) {
  server.use(
    http.post(apiUrl("/auth/refresh"), () =>
      HttpResponse.json(testAccessTokenResponse),
    ),
    http.get(apiUrl("/users/me"), () => HttpResponse.json(user)),
  )
}

function setupMechanicFlow() {
  server.use(
    http.get(apiUrl("/vehicles"), () =>
      HttpResponse.json({
        items: [vehicle],
        total: 1,
        limit: VEHICLES_LIMIT,
        offset: 0,
      } satisfies VehicleList),
    ),
    http.get(apiUrl("/trips"), () =>
      HttpResponse.json({
        items: [trip],
        total: 1,
        limit: MECHANIC_RECENT_TRIPS_LIMIT,
        offset: 0,
      } satisfies TripList),
    ),
    http.get(apiUrl("/dtc/P0115"), () => HttpResponse.json(p0115Entry)),
  )
}

describe("mechanic flow", () => {
  it("navigates from the mechanic dashboard to DTC details and the importer", async () => {
    const user = userEvent.setup()
    mockAuthenticatedAs(testMechanicUser)
    setupMechanicFlow()

    const { router } = renderWithRouter(routes, {
      initialEntries: ["/mechanic"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Mechanik" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("Volkswagen Touran")).toBeInTheDocument()
    const warningList = await screen.findByRole("list", {
      name: "Ostrzeżenia DTC trasy #11",
    })

    await user.click(
      within(warningList).getByRole("link", { name: "P0115" }),
    )

    expect(
      await screen.findByRole("heading", { name: "Kod DTC" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("Sprawdź czujnik ECT oraz wiązkę.")).toBeVisible()
    expect(
      screen.getByRole("heading", { name: "Wskazówka dla mechanika" }),
    ).toBeInTheDocument()
    expect(screen.queryByText(p0115Entry.driver_advice)).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/mechanic/dtc/P0115")

    await user.click(
      screen.getByRole("link", { name: "Wróć do panelu mechanika" }),
    )

    expect(
      await screen.findByRole("heading", { name: "Mechanik" }),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole("link", { name: "Importuj trasę z pliku" }),
    )

    expect(
      await screen.findByRole("heading", { name: "Importer tras" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Wróć do panelu mechanika" }),
    ).toHaveAttribute("href", "/mechanic")
    expect(router.state.location.pathname).toBe("/mechanic/import")
  })
})
