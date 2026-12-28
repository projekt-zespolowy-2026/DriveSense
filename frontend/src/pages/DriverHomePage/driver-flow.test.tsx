import { screen, waitFor, within } from "@testing-library/react"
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
import { DRIVER_RECENT_TRIPS_LIMIT } from "@/lib/trip-format"
import { routes } from "@/route"
import {
  TEST_API_BASE_URL,
  problemResponse,
  testAccessTokenResponse,
  testUser,
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import faultTripFixtureRaw from "../../../../data/trips/trip_fault_p0115.json?raw"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

interface FaultTripFixture {
  device_id: string
  vin: string
  start_time: string
  end_time: string
  dtc_codes: string[]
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

const p0115Entry: DtcCode = {
  code: "P0115",
  description_pl:
    "Usterka obwodu czujnika temperatury cieczy chłodzącej silnika",
  severity: "moderate",
  driver_advice:
    "Możesz ostrożnie dojechać do serwisu, ale wskaźnik temperatury może pokazywać błędne wartości.",
}

function mockAuthenticatedAs(user: User) {
  server.use(
    http.post(apiUrl("/auth/refresh"), () =>
      HttpResponse.json(testAccessTokenResponse),
    ),
    http.get(apiUrl("/users/me"), () => HttpResponse.json(user)),
  )
}

function setupDriverFlow() {
  server.use(
    http.get(apiUrl("/trips"), () =>
      HttpResponse.json({
        items: [faultTrip],
        total: 1,
        limit: DRIVER_RECENT_TRIPS_LIMIT,
        offset: 0,
      } satisfies TripList),
    ),
    http.get(apiUrl("/vehicles"), () =>
      HttpResponse.json({
        items: [faultVehicle],
        total: 1,
        limit: 200,
        offset: 0,
      } satisfies VehicleList),
    ),
    http.get(apiUrl(`/trips/${FAULT_TRIP_ID}/health`), () =>
      problemResponse(404),
    ),
    http.get(apiUrl("/dtc/P0115"), () => HttpResponse.json(p0115Entry)),
  )
}

describe("driver flow", () => {
  it("shows vehicles, fault trip warning and unavailable health, then opens DTC details", async () => {
    const user = userEvent.setup()
    mockAuthenticatedAs(testUser)
    setupDriverFlow()

    const { router } = renderWithRouter(routes, {
      initialEntries: ["/driver"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole("heading", { name: "Pojazdy" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("Volkswagen Touran")).toBeInTheDocument()
    expect(
      screen.getByRole("link", {
        name: "Trasy pojazdu: Volkswagen Touran (WVGZZZ1TZ6W121203)",
      }),
    ).toHaveAttribute("href", "/driver/trips?vehicle_id=7")

    expect(
      await screen.findByRole("heading", { name: "Ostatnie trasy" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Szczegóły trasy #11" }),
    ).toHaveAttribute("href", "/driver/trips/11")

    expect(
      await screen.findByRole("heading", { name: "Analiza niedostępna" }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/raport zdrowia tej trasy nie jest jeszcze dostępny/i),
    ).toBeInTheDocument()

    const warningList = await screen.findByRole("list", {
      name: "Ostrzeżenia DTC trasy #11",
    })
    expect(
      within(warningList).getByRole("link", { name: "P0115" }),
    ).toHaveAttribute("href", "/driver/dtc/P0115")
    expect(
      await within(warningList).findByText(p0115Entry.driver_advice),
    ).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()

    await user.click(
      within(warningList).getByRole("link", { name: "P0115" }),
    )

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/driver/dtc/P0115")
    })
    expect(
      await screen.findByRole("heading", { name: "Kod DTC" }),
    ).toBeInTheDocument()
    expect(await screen.findByText(p0115Entry.driver_advice)).toBeVisible()
    expect(
      screen.getByRole("link", { name: "Wróć do panelu kierowcy" }),
    ).toHaveAttribute("href", "/driver")
    expect(
      screen.queryByRole("heading", { name: "Wskazówka dla mechanika" }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })
})
