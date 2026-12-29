import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type {
  User,
  UserList,
  Vehicle,
  VehicleList,
} from "@/api/generated/model"
import {
  problemResponse,
  TEST_API_BASE_URL,
  testUser,
  testVehicle,
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import { AdminVehiclesPage } from "./admin-vehicles-page"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

function makeVehicle(id: number, overrides: Partial<Vehicle> = {}): Vehicle {
  return {
    id,
    vin: `WAUZZZ8V0JA${String(id).padStart(6, "0")}`,
    make: "Skoda",
    model: "Octavia",
    year: 2021,
    owner_id: testUser.id,
    status: "active",
    ...overrides,
  }
}

function makeUser(id: number, overrides: Partial<User> = {}): User {
  return {
    id,
    email: `user${id}@example.com`,
    role: "driver",
    status: "active",
    created_at: "2026-11-01T09:00:00Z",
    ...overrides,
  }
}

function renderPage(initialEntry = "/admin/vehicles") {
  return renderWithRouter(
    [{ path: "/admin/vehicles", element: <AdminVehiclesPage /> }],
    { initialEntries: [initialEntry] },
  )
}

describe("AdminVehiclesPage list", () => {
  it("renders vehicles with owner and status labels", async () => {
    const requests: URLSearchParams[] = []
    server.use(
      http.get(apiUrl("/vehicles"), ({ request }) => {
        requests.push(new URL(request.url).searchParams)
        return HttpResponse.json({
          items: [
            testVehicle,
            makeVehicle(8, {
              make: "Ford",
              model: "Focus",
              year: 2018,
              owner_id: null,
              status: "inactive",
            }),
            makeVehicle(9, { vin: "WVGZZZ1TZ6W121203", owner_id: 99 }),
          ],
          total: 3,
          limit: 20,
          offset: 0,
        } satisfies VehicleList)
      }),
      http.get(apiUrl("/users"), () =>
        HttpResponse.json({
          items: [testUser],
          total: 1,
          limit: 200,
          offset: 0,
        } satisfies UserList),
      ),
    )
    renderPage()

    expect(
      await screen.findByRole("heading", { name: "Pojazdy" }),
    ).toBeInTheDocument()
    const table = await screen.findByRole("table")
    const rows = within(table).getAllByRole("row")
    expect(rows).toHaveLength(4)
    expect(rows[1]).toHaveTextContent(testVehicle.vin)
    expect(rows[1]).toHaveTextContent("Skoda Octavia")
    expect(rows[1]).toHaveTextContent("2021")
    expect(rows[1]).toHaveTextContent(testUser.email)
    expect(rows[1]).toHaveTextContent("Aktywny")
    expect(rows[2]).toHaveTextContent("Ford Focus")
    expect(rows[2]).toHaveTextContent("Nieprzypisany")
    expect(rows[2]).toHaveTextContent("Nieaktywny")
    expect(rows[3]).toHaveTextContent("Użytkownik #99")

    expect(screen.getByText("Wyświetlane 1–3 z 3")).toBeInTheDocument()
    expect(screen.getByText("Strona 1 z 1")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Poprzednia" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Następna" })).toBeDisabled()
    expect(requests).toHaveLength(1)
    expect(requests[0].get("limit")).toBe("20")
    expect(requests[0].get("offset")).toBe("0")
  })

  it("loads all user lookup pages to resolve owners", async () => {
    const userRequests: URLSearchParams[] = []
    server.use(
      http.get(apiUrl("/vehicles"), () =>
        HttpResponse.json({
          items: [makeVehicle(1, { owner_id: 18 })],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies VehicleList),
      ),
      http.get(apiUrl("/users"), ({ request }) => {
        const params = new URL(request.url).searchParams
        userRequests.push(params)
        const offset = Number(params.get("offset") ?? 0)
        const users =
          offset === 0 ? [testUser] : [makeUser(18, { email: "anna@example.com" })]
        return HttpResponse.json({
          items: users,
          total: 2,
          limit: 200,
          offset,
        } satisfies UserList)
      }),
    )
    renderPage()

    expect(await screen.findByText("anna@example.com")).toBeInTheDocument()
    await waitFor(() => {
      expect(userRequests.map((params) => params.get("offset"))).toEqual([
        "0",
        "1",
      ])
    })
  })

  it("paginates with limit and offset and keeps the page in the URL", async () => {
    const offsets: string[] = []
    server.use(
      http.get(apiUrl("/vehicles"), ({ request }) => {
        const offset = Number(
          new URL(request.url).searchParams.get("offset") ?? 0,
        )
        offsets.push(String(offset))
        const items =
          offset === 20
            ? Array.from({ length: 5 }, (_, index) =>
                makeVehicle(offset + index + 1),
              )
            : [makeVehicle(1)]
        return HttpResponse.json({
          items,
          total: 25,
          limit: 20,
          offset,
        } satisfies VehicleList)
      }),
    )
    const { router } = renderPage("/admin/vehicles?page=2")

    expect(await screen.findByText("WAUZZZ8V0JA000021")).toBeInTheDocument()
    expect(screen.getByText("Wyświetlane 21–25 z 25")).toBeInTheDocument()
    expect(screen.getByText("Strona 2 z 2")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Następna" })).toBeDisabled()

    await userEvent.click(
      screen.getByRole("button", { name: "Poprzednia" }),
    )

    expect(await screen.findByText("WAUZZZ8V0JA000001")).toBeInTheDocument()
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
      http.get(apiUrl("/vehicles"), ({ request }) => {
        offsets.push(new URL(request.url).searchParams.get("offset") ?? "")
        return HttpResponse.json({
          items: [testVehicle],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies VehicleList)
      }),
    )
    renderPage("/admin/vehicles?page=abc")

    expect(await screen.findByText(testVehicle.vin)).toBeInTheDocument()
    await waitFor(() => {
      expect(offsets).toEqual(["0"])
    })
  })

  it("shows the empty state when there are no vehicles", async () => {
    server.use(
      http.get(apiUrl("/vehicles"), () =>
        HttpResponse.json({
          items: [],
          total: 0,
          limit: 20,
          offset: 0,
        } satisfies VehicleList),
      ),
    )
    renderPage()

    expect(await screen.findByText("Brak pojazdów")).toBeInTheDocument()
    expect(
      screen.getByText("Nie znaleziono żadnych pojazdów do wyświetlenia."),
    ).toBeInTheDocument()
  })

  it("shows an out-of-range state and returns to the first page", async () => {
    const offsets: string[] = []
    server.use(
      http.get(apiUrl("/vehicles"), ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get("offset"))
        offsets.push(String(offset))
        return HttpResponse.json({
          items: offset === 0 ? [makeVehicle(1)] : [],
          total: 25,
          limit: 20,
          offset,
        } satisfies VehicleList)
      }),
    )
    const { router } = renderPage("/admin/vehicles?page=3")

    expect(
      await screen.findByText("Brak pojazdów na tej stronie"),
    ).toBeInTheDocument()
    expect(screen.getByText(/dostępne strony: 1–2/)).toBeInTheDocument()

    await userEvent.click(
      screen.getByRole("button", { name: "Przejdź do pierwszej strony" }),
    )

    expect(await screen.findByText("WAUZZZ8V0JA000001")).toBeInTheDocument()
    expect(router.state.location.search).toBe("")
    await waitFor(() => {
      expect(offsets).toEqual(["40", "0"])
    })
  })

  it("shows an error, retries and recovers", async () => {
    let calls = 0
    server.use(
      http.get(apiUrl("/vehicles"), () => {
        calls += 1
        if (calls === 1) {
          return problemResponse(500)
        }
        return HttpResponse.json({
          items: [testVehicle],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies VehicleList)
      }),
    )
    renderPage()

    expect(
      await screen.findByText("Nie udało się wczytać pojazdów"),
    ).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole("button", { name: "Spróbuj ponownie" }),
    )

    expect(await screen.findByText(testVehicle.vin)).toBeInTheDocument()
    expect(calls).toBe(2)
  })
})
