import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import { getUser } from "./api/generated"
import type { Trip, User } from "./api/generated/model"
import { createAuthSessionStore } from "./auth/session-store"
import { routes } from "./route"
import {
  TEST_API_BASE_URL,
  problemResponse,
  testAccessTokenResponse,
  testAdminUser,
  testMechanicUser,
  testUser,
  unauthorizedResponse,
} from "./test/mocks/handlers"
import { server } from "./test/mocks/server"
import { renderWithRouter } from "./test/render"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

const roleRoutes: ReadonlyArray<
  readonly [string, string, string, User]
> = [
  ["driver", "/driver", "Kierowca", testUser],
  ["mechanic", "/mechanic", "Mechanik", testMechanicUser],
  ["admin", "/admin", "Administrator", testAdminUser],
]

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function mockAuthenticatedAs(user: User) {
  server.use(
    http.post(apiUrl("/auth/refresh"), () =>
      HttpResponse.json(testAccessTokenResponse),
    ),
    http.get(apiUrl("/users/me"), () => HttpResponse.json(user)),
  )
}

async function submitLogin(
  user: ReturnType<typeof userEvent.setup>,
  email = "jan.kowalski@example.com",
  password = "secret-pass",
) {
  await screen.findByRole("heading", { name: "Logowanie" })
  await user.type(screen.getByLabelText("E-mail"), email)
  await user.type(screen.getByLabelText("Hasło"), password)
  await user.click(screen.getByRole("button", { name: "Zaloguj się" }))
}

describe("protected routes and role routing", () => {
  it.each([
    ["/driver", "/driver", "Kierowca"],
    ["/driver?tab=trips&page=2", "/driver?tab=trips&page=2", "Kierowca"],
    ["/driver/trips/11", "/driver/trips/11", "Kierowca"],
    ["/driver/dtc/P0420", "/driver/dtc/P0420", "Kierowca"],
    ["/mechanic?tab=service", "/mechanic?tab=service", "Mechanik"],
    ["/mechanic/trips/11", "/mechanic/trips/11", "Mechanik"],
    ["/mechanic/dtc", "/mechanic/dtc", "Mechanik"],
    ["/mechanic/dtc/P0420", "/mechanic/dtc/P0420", "Mechanik"],
    ["/mechanic/import", "/mechanic/import", "Mechanik"],
    ["/admin?section=users#list", "/admin?section=users#list", "Administrator"],
    ["/admin/users", "/admin/users", "Użytkownicy"],
    ["/admin/vehicles", "/admin/vehicles", "Pojazdy"],
    ["/admin/devices", "/admin/devices", "Urządzenia"],
    ["/admin/import", "/admin/import", "Administrator"],
    ["/admin/trips/11", "/admin/trips/11", "Administrator"],
  ])(
    "redirects anonymous users from %s to /login with returnTo",
    async (path, expectedReturnTo, heading) => {
      const { router } = renderWithRouter(routes, {
        initialEntries: [path],
        withAuth: true,
      })

      expect(
        await screen.findByRole("heading", { name: "Logowanie" }),
      ).toBeInTheDocument()
      expect(router.state.location.pathname).toBe("/login")
      expect(router.state.historyAction).toBe("REPLACE")
      expect(
        new URLSearchParams(router.state.location.search).get("returnTo"),
      ).toBe(expectedReturnTo)
      expect(
        screen.queryByRole("heading", { name: heading }),
      ).not.toBeInTheDocument()
    },
  )

  it.each(roleRoutes)(
    "allows authenticated %s users on their own route %s",
    async (_role, path, heading, user) => {
      mockAuthenticatedAs(user)
      const { router } = renderWithRouter(routes, {
        initialEntries: [path],
        withAuth: true,
      })

      expect(
        await screen.findByRole("heading", { name: heading }),
      ).toBeInTheDocument()
      expect(router.state.location.pathname).toBe(path)
      expect(
        screen.queryByRole("heading", { name: "Logowanie" }),
      ).not.toBeInTheDocument()
    },
  )

  it.each([
    ["driver", "/driver/trips", "Panel kierowcy", testUser],
    ["mechanic", "/mechanic/trips", "Panel mechanika", testMechanicUser],
  ] as const)(
    "allows authenticated %s users on their trips route %s with active navigation",
    async (_role, path, homeLabel, user) => {
      mockAuthenticatedAs(user)
      server.use(
        http.get(apiUrl("/trips"), () =>
          HttpResponse.json({
            items: [],
            total: 0,
            limit: 20,
            offset: 0,
          }),
        ),
        http.get(apiUrl("/vehicles"), () =>
          HttpResponse.json({
            items: [],
            total: 0,
            limit: 200,
            offset: 0,
          }),
        ),
      )
      const { router } = renderWithRouter(routes, {
        initialEntries: [path],
        withAuth: true,
      })

      expect(
        await screen.findByRole("heading", { name: "Trasy" }),
      ).toBeInTheDocument()
      expect(await screen.findByText("Brak tras")).toBeInTheDocument()
      expect(router.state.location.pathname).toBe(path)

      const nav = screen.getByRole("navigation", {
        name: "Nawigacja główna",
      })
      expect(within(nav).getByRole("link", { name: "Trasy" })).toHaveAttribute(
        "aria-current",
        "page",
      )
      expect(
        within(nav).getByRole("link", { name: homeLabel }),
      ).not.toHaveAttribute("aria-current")
    },
  )

  it.each([
    ["driver", "/driver/trips/11", "Panel kierowcy", testUser],
    ["mechanic", "/mechanic/trips/11", "Panel mechanika", testMechanicUser],
  ] as const)(
    "allows authenticated %s users on their trip details route %s with active navigation",
    async (role, path, homeLabel, user) => {
      mockAuthenticatedAs(user)
      const trip: Trip = {
        id: 11,
        device_id: "device-11",
        vehicle_id: 7,
        vin: "WAUZZZ8V0JA123456",
        start_time: "2026-12-01T10:00:00Z",
        end_time: "2026-12-01T10:25:00Z",
        source: "device",
        dtc_codes: ["P0420"],
        created_at: "2026-12-01T10:25:00Z",
      }
      server.use(
        http.get(apiUrl("/trips/11"), () => HttpResponse.json(trip)),
        http.get(apiUrl("/trips/11/telemetry"), () =>
          HttpResponse.json({ trip_id: 11, total: 0, items: [] }),
        ),
        http.get(apiUrl("/trips/11/health"), () => problemResponse(404)),
      )
      const { router } = renderWithRouter(routes, {
        initialEntries: [path],
        withAuth: true,
      })

      expect(
        await screen.findByRole("heading", { name: "Szczegóły trasy" }),
      ).toBeInTheDocument()
      expect(
        await screen.findByText("WAUZZZ8V0JA123456"),
      ).toBeInTheDocument()
      expect(router.state.location.pathname).toBe(path)
      expect(screen.getByRole("link", { name: "P0420" })).toHaveAttribute(
        "href",
        `/${role}/dtc/P0420`,
      )
      expect(
        screen.getByRole("link", { name: "Wróć do listy tras" }),
      ).toHaveAttribute("href", `/${role}/trips`)

      const nav = screen.getByRole("navigation", {
        name: "Nawigacja główna",
      })
      expect(within(nav).getByRole("link", { name: "Trasy" })).toHaveAttribute(
        "aria-current",
        "page",
      )
      expect(
        within(nav).getByRole("link", { name: homeLabel }),
      ).not.toHaveAttribute("aria-current")
    },
  )

  it("allows an authenticated mechanic on the DTC catalog route with active navigation", async () => {
    mockAuthenticatedAs(testMechanicUser)
    server.use(
      http.get(apiUrl("/dtc"), () =>
        HttpResponse.json({
          items: [],
          total: 0,
          limit: 5,
          offset: 0,
        }),
      ),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/mechanic/dtc"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Katalog DTC" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("Brak kodów DTC")).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/mechanic/dtc")

    const nav = screen.getByRole("navigation", {
      name: "Nawigacja główna",
    })
    expect(
      within(nav).getByRole("link", { name: "Katalog DTC" }),
    ).toHaveAttribute("aria-current", "page")
    expect(
      within(nav).getByRole("link", { name: "Panel mechanika" }),
    ).not.toHaveAttribute("aria-current")
  })

  it("allows an authenticated mechanic on the importer route", async () => {
    mockAuthenticatedAs(testMechanicUser)
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/mechanic/import"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Importer tras" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("group", { name: "Strefa upuszczania pliku" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Pobierz przykładowy plik CSV" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Wróć do panelu mechanika" }),
    ).toHaveAttribute("href", "/mechanic")
    expect(router.state.location.pathname).toBe("/mechanic/import")
  })

  it("allows an authenticated admin on the users route with active navigation", async () => {
    mockAuthenticatedAs(testAdminUser)
    server.use(
      http.get(apiUrl("/users"), () =>
        HttpResponse.json({
          items: [],
          total: 0,
          limit: 20,
          offset: 0,
        }),
      ),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/admin/users"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Użytkownicy" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("Brak użytkowników")).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/admin/users")

    const nav = screen.getByRole("navigation", {
      name: "Nawigacja główna",
    })
    expect(
      within(nav).getByRole("link", { name: "Użytkownicy" }),
    ).toHaveAttribute("aria-current", "page")
    expect(
      within(nav).getByRole("link", { name: "Panel administratora" }),
    ).not.toHaveAttribute("aria-current")
  })

  it("allows an authenticated admin on the vehicles route with active navigation", async () => {
    mockAuthenticatedAs(testAdminUser)
    server.use(
      http.get(apiUrl("/vehicles"), () =>
        HttpResponse.json({
          items: [],
          total: 0,
          limit: 20,
          offset: 0,
        }),
      ),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/admin/vehicles"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Pojazdy" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("Brak pojazdów")).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/admin/vehicles")

    const nav = screen.getByRole("navigation", {
      name: "Nawigacja główna",
    })
    expect(
      within(nav).getByRole("link", { name: "Pojazdy" }),
    ).toHaveAttribute("aria-current", "page")
    expect(
      within(nav).getByRole("link", { name: "Użytkownicy" }),
    ).not.toHaveAttribute("aria-current")
  })

  it("links the admin dashboard to vehicles and opens them", async () => {
    const user = userEvent.setup()
    mockAuthenticatedAs(testAdminUser)
    server.use(
      http.get(apiUrl("/vehicles"), () =>
        HttpResponse.json({
          items: [],
          total: 0,
          limit: 20,
          offset: 0,
        }),
      ),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/admin"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Administrator" }),
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole("link", { name: "Zarządzaj pojazdami" }),
    )

    expect(
      await screen.findByRole("heading", { name: "Pojazdy" }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/admin/vehicles")
  })

  it("allows an authenticated admin on the devices route with active navigation", async () => {
    mockAuthenticatedAs(testAdminUser)
    server.use(
      http.get(apiUrl("/devices"), () =>
        HttpResponse.json({
          items: [],
          total: 0,
          limit: 20,
          offset: 0,
        }),
      ),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/admin/devices"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Urządzenia" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("Brak urządzeń")).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/admin/devices")

    const nav = screen.getByRole("navigation", {
      name: "Nawigacja główna",
    })
    expect(
      within(nav).getByRole("link", { name: "Urządzenia" }),
    ).toHaveAttribute("aria-current", "page")
    expect(
      within(nav).getByRole("link", { name: "Pojazdy" }),
    ).not.toHaveAttribute("aria-current")
  })

  it("links the admin dashboard to devices and opens them", async () => {
    const user = userEvent.setup()
    mockAuthenticatedAs(testAdminUser)
    server.use(
      http.get(apiUrl("/devices"), () =>
        HttpResponse.json({
          items: [],
          total: 0,
          limit: 20,
          offset: 0,
        }),
      ),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/admin"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Administrator" }),
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole("link", { name: "Zarządzaj urządzeniami" }),
    )

    expect(
      await screen.findByRole("heading", { name: "Urządzenia" }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/admin/devices")
  })

  it("allows an authenticated admin on the importer route", async () => {
    mockAuthenticatedAs(testAdminUser)
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/admin/import"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Importer tras" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("group", { name: "Strefa upuszczania pliku" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Wróć do panelu administratora" }),
    ).toHaveAttribute("href", "/admin")
    expect(router.state.location.pathname).toBe("/admin/import")
  })

  it("links the admin dashboard to the importer and opens it", async () => {
    const user = userEvent.setup()
    mockAuthenticatedAs(testAdminUser)
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/admin"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Administrator" }),
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole("link", { name: "Importuj trasę z pliku" }),
    )

    expect(
      await screen.findByRole("heading", { name: "Importer tras" }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/admin/import")
  })

  it("links the admin dashboard to users and opens them", async () => {
    const user = userEvent.setup()
    mockAuthenticatedAs(testAdminUser)
    server.use(
      http.get(apiUrl("/users"), () =>
        HttpResponse.json({
          items: [],
          total: 0,
          limit: 20,
          offset: 0,
        }),
      ),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/admin"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Administrator" }),
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole("link", { name: "Zarządzaj użytkownikami" }),
    )

    expect(
      await screen.findByRole("heading", { name: "Użytkownicy" }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/admin/users")
  })

  it("allows an authenticated admin on the trip details route with back to admin", async () => {
    mockAuthenticatedAs(testAdminUser)
    const trip: Trip = {
      id: 11,
      device_id: "device-11",
      vehicle_id: 7,
      vin: "WAUZZZ8V0JA123456",
      start_time: "2026-12-01T10:00:00Z",
      end_time: "2026-12-01T10:25:00Z",
      source: "import_json",
      dtc_codes: ["P0420"],
      created_at: "2026-12-01T10:25:00Z",
    }
    server.use(
      http.get(apiUrl("/trips/11"), () => HttpResponse.json(trip)),
      http.get(apiUrl("/trips/11/telemetry"), () =>
        HttpResponse.json({ trip_id: 11, total: 0, items: [] }),
      ),
      http.get(apiUrl("/trips/11/health"), () => problemResponse(404)),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/admin/trips/11"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Szczegóły trasy" }),
    ).toBeInTheDocument()
    expect(
      await screen.findByText("WAUZZZ8V0JA123456"),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Wróć do panelu administratora" }),
    ).toHaveAttribute("href", "/admin")
    expect(screen.getByText("P0420")).toBeInTheDocument()
    expect(
      screen.queryByRole("link", { name: "P0420" }),
    ).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/admin/trips/11")
  })

  it("allows an authenticated driver on the DTC details route", async () => {
    mockAuthenticatedAs(testUser)
    server.use(
      http.get(apiUrl("/dtc/P0420"), () =>
        HttpResponse.json({
          code: "P0420",
          description_pl: "Sprawność katalizatora poniżej progu",
          severity: "moderate",
          driver_advice: "Umów wizytę w serwisie.",
        }),
      ),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/driver/dtc/P0420"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Kod DTC" }),
    ).toBeInTheDocument()
    expect(
      await screen.findByText("Sprawność katalizatora poniżej progu"),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Wróć do panelu kierowcy" }),
    ).toHaveAttribute("href", "/driver")
    expect(router.state.location.pathname).toBe("/driver/dtc/P0420")
  })

  it("allows an authenticated mechanic on the DTC details route with mechanic advice", async () => {
    mockAuthenticatedAs(testMechanicUser)
    server.use(
      http.get(apiUrl("/dtc/P0420"), () =>
        HttpResponse.json({
          code: "P0420",
          description_pl: "Sprawność katalizatora poniżej progu",
          severity: "moderate",
          driver_advice: "Umów wizytę w serwisie.",
          mechanic_advice: "Sprawdź sprawność katalizatora i sond lambda.",
        }),
      ),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/mechanic/dtc/P0420"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Kod DTC" }),
    ).toBeInTheDocument()
    expect(
      await screen.findByText("Sprawdź sprawność katalizatora i sond lambda."),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("heading", { name: "Wskazówka dla mechanika" }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Wskazówka dla kierowcy" }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Wróć do panelu mechanika" }),
    ).toHaveAttribute("href", "/mechanic")
    expect(router.state.location.pathname).toBe("/mechanic/dtc/P0420")
  })

  it("renders the trip not-found view for a foreign trip route", async () => {
    mockAuthenticatedAs(testUser)
    server.use(
      http.get(apiUrl("/trips/99"), () => problemResponse(404)),
      http.get(apiUrl("/trips/99/telemetry"), () =>
        HttpResponse.json({ trip_id: 99, total: 0, items: [] }),
      ),
      http.get(apiUrl("/trips/99/health"), () => problemResponse(404)),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/driver/trips/99"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Nie znaleziono trasy" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Wróć do listy tras" }),
    ).toHaveAttribute("href", "/driver/trips")
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/driver/trips/99")
  })

  const wrongRoleCases: ReadonlyArray<
    readonly [string, User, string, string, string, string]
  > = [
    ["driver -> mechanic", testUser, "/mechanic?tab=service", "/driver", "Kierowca", "Mechanik"],
    ["driver -> mechanic trips", testUser, "/mechanic/trips", "/driver", "Kierowca", "Trasy"],
    ["driver -> mechanic trip details", testUser, "/mechanic/trips/11", "/driver", "Kierowca", "Szczegóły trasy"],
    ["driver -> mechanic DTC catalog", testUser, "/mechanic/dtc", "/driver", "Kierowca", "Katalog DTC"],
    ["driver -> mechanic DTC details", testUser, "/mechanic/dtc/P0420", "/driver", "Kierowca", "Kod DTC"],
    ["driver -> mechanic importer", testUser, "/mechanic/import", "/driver", "Kierowca", "Importer tras"],
    ["driver -> admin", testUser, "/admin?section=users", "/driver", "Kierowca", "Administrator"],
    ["driver -> admin users", testUser, "/admin/users", "/driver", "Kierowca", "Użytkownicy"],
    ["driver -> admin importer", testUser, "/admin/import", "/driver", "Kierowca", "Importer tras"],
    ["driver -> admin trip details", testUser, "/admin/trips/11", "/driver", "Kierowca", "Szczegóły trasy"],
    ["mechanic -> driver", testMechanicUser, "/driver?tab=trips", "/mechanic", "Mechanik", "Kierowca"],
    ["mechanic -> driver trips", testMechanicUser, "/driver/trips", "/mechanic", "Mechanik", "Trasy"],
    ["mechanic -> driver trip details", testMechanicUser, "/driver/trips/11", "/mechanic", "Mechanik", "Szczegóły trasy"],
    ["mechanic -> driver DTC details", testMechanicUser, "/driver/dtc/P0420", "/mechanic", "Mechanik", "Kod DTC"],
    ["mechanic -> admin", testMechanicUser, "/admin?section=users", "/mechanic", "Mechanik", "Administrator"],
    ["mechanic -> admin users", testMechanicUser, "/admin/users", "/mechanic", "Mechanik", "Użytkownicy"],
    ["mechanic -> admin importer", testMechanicUser, "/admin/import", "/mechanic", "Mechanik", "Importer tras"],
    ["mechanic -> admin trip details", testMechanicUser, "/admin/trips/11", "/mechanic", "Mechanik", "Szczegóły trasy"],
    ["admin -> driver", testAdminUser, "/driver?tab=trips", "/admin", "Administrator", "Kierowca"],
    ["admin -> driver trips", testAdminUser, "/driver/trips", "/admin", "Administrator", "Trasy"],
    ["admin -> mechanic", testAdminUser, "/mechanic?tab=service", "/admin", "Administrator", "Mechanik"],
    ["admin -> mechanic trips", testAdminUser, "/mechanic/trips", "/admin", "Administrator", "Trasy"],
    ["admin -> mechanic importer", testAdminUser, "/mechanic/import", "/admin", "Administrator", "Importer tras"],
  ]

  it.each(wrongRoleCases)(
    "redirects wrong-role access (%s) to the user's own role home without protected content",
    async (
      _label,
      user,
      initialPath,
      expectedPath,
      expectedHeading,
      blockedHeading,
    ) => {
      mockAuthenticatedAs(user)
      const { router } = renderWithRouter(routes, {
        initialEntries: [initialPath],
        withAuth: true,
      })

      expect(
        await screen.findByRole("heading", { name: expectedHeading }),
      ).toBeInTheDocument()
      await waitFor(() => {
        expect(router.state.location.pathname).toBe(expectedPath)
      })
      expect(router.state.location.search).toBe("")
      expect(router.state.historyAction).toBe("REPLACE")
      expect(
        screen.queryByRole("heading", { name: blockedHeading }),
      ).not.toBeInTheDocument()
    },
  )

  it.each(roleRoutes)(
    "redirects authenticated %s users from / to their role home with replace",
    async (_role, homePath, heading, user) => {
      mockAuthenticatedAs(user)
      const { router } = renderWithRouter(routes, {
        initialEntries: ["/"],
        withAuth: true,
      })

      expect(
        await screen.findByRole("heading", { name: heading }),
      ).toBeInTheDocument()
      await waitFor(() => {
        expect(router.state.location.pathname).toBe(homePath)
      })
      expect(router.state.historyAction).toBe("REPLACE")
      expect(
        screen.queryByRole("heading", { name: "Logowanie" }),
      ).not.toBeInTheDocument()
    },
  )

  it("redirects anonymous users from / to /login without a returnTo loop", async () => {
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Logowanie" }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/login")
    expect(router.state.location.search).toBe("")
    expect(router.state.historyAction).toBe("REPLACE")
    expect(
      screen.queryByRole("heading", { name: "Kierowca" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Mechanik" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Administrator" }),
    ).not.toBeInTheDocument()
  })

  it("shows a checking loader on / without protected content and then redirects", async () => {
    let refreshCalls = 0
    const gate = deferred<Response>()
    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return gate.promise
      }),
      http.get(apiUrl("/users/me"), () => HttpResponse.json(testAdminUser)),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/"],
      withAuth: true,
    })

    expect(screen.getByRole("status")).toHaveTextContent("Sprawdzanie sesji…")
    expect(
      screen.queryByRole("heading", { name: "Administrator" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Logowanie" }),
    ).not.toBeInTheDocument()

    await act(async () => {
      gate.resolve(HttpResponse.json(testAccessTokenResponse))
    })

    expect(
      await screen.findByRole("heading", { name: "Administrator" }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/admin")
    expect(router.state.historyAction).toBe("REPLACE")
    expect(refreshCalls).toBe(1)
  })

  it("shows a checking loader while bootstrapping a protected route and no protected content", async () => {
    let refreshCalls = 0
    const gate = deferred<Response>()
    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return gate.promise
      }),
    )
    renderWithRouter(routes, {
      initialEntries: ["/driver"],
      withAuth: true,
    })

    expect(screen.getByRole("status")).toHaveTextContent("Sprawdzanie sesji…")
    expect(
      screen.queryByRole("heading", { name: "Kierowca" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Logowanie" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("navigation", { name: "Nawigacja główna" }),
    ).not.toBeInTheDocument()

    await act(async () => {
      gate.resolve(HttpResponse.json(testAccessTokenResponse))
    })

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()
    expect(refreshCalls).toBe(1)
  })

  it("shows a retryable error screen on a protected route and recovers on retry", async () => {
    const user = userEvent.setup()
    let refreshCalls = 0
    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        if (refreshCalls === 1) {
          return problemResponse(500)
        }
        return HttpResponse.json(testAccessTokenResponse)
      }),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/driver"],
      withAuth: true,
    })

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nie udało się sprawdzić sesji",
    )
    expect(
      screen.queryByRole("heading", { name: "Kierowca" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Logowanie" }),
    ).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/driver")

    await user.click(
      screen.getByRole("button", { name: "Spróbuj ponownie" }),
    )

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()
    expect(refreshCalls).toBe(2)
    expect(router.state.location.pathname).toBe("/driver")
  })

  it("shows a retryable error screen on / and recovers to the role home", async () => {
    const user = userEvent.setup()
    let refreshCalls = 0
    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        if (refreshCalls === 1) {
          return problemResponse(500)
        }
        return HttpResponse.json(testAccessTokenResponse)
      }),
      http.get(apiUrl("/users/me"), () => HttpResponse.json(testMechanicUser)),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/"],
      withAuth: true,
    })

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nie udało się sprawdzić sesji",
    )
    expect(
      screen.queryByRole("heading", { name: "Logowanie" }),
    ).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/")

    await user.click(
      screen.getByRole("button", { name: "Spróbuj ponownie" }),
    )

    expect(
      await screen.findByRole("heading", { name: "Mechanik" }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/mechanic")
    expect(refreshCalls).toBe(2)
  })

  it("performs only one refresh bootstrap under React StrictMode", async () => {
    let refreshCalls = 0
    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return HttpResponse.json(testAccessTokenResponse)
      }),
    )
    renderWithRouter(routes, {
      initialEntries: ["/driver"],
      withAuth: true,
      strictMode: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(refreshCalls).toBe(1)
  })
})

describe("login route redirects and safe returnTo", () => {
  it.each(roleRoutes)(
    "redirects an already authenticated %s user away from /login without rendering the form",
    async (_role, homePath, heading, user) => {
      mockAuthenticatedAs(user)
      const { router } = renderWithRouter(routes, {
        initialEntries: ["/login"],
        withAuth: true,
      })

      expect(
        await screen.findByRole("heading", { name: heading }),
      ).toBeInTheDocument()
      expect(router.state.location.pathname).toBe(homePath)
      expect(router.state.historyAction).toBe("REPLACE")
      expect(
        screen.queryByRole("heading", { name: "Logowanie" }),
      ).not.toBeInTheDocument()
      expect(screen.queryByLabelText("E-mail")).not.toBeInTheDocument()
    },
  )

  it("honors a safe returnTo for already authenticated visitors to /login", async () => {
    mockAuthenticatedAs(testUser)
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/login?returnTo=%2Fdriver%3Ftab%3Dtrips"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/driver")
    })
    expect(router.state.location.search).toBe("?tab=trips")
    expect(router.state.historyAction).toBe("REPLACE")
    expect(screen.queryByLabelText("E-mail")).not.toBeInTheDocument()
  })

  it("resolves a wrong-role returnTo for authenticated visitors through RequireRole", async () => {
    mockAuthenticatedAs(testUser)
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/login?returnTo=%2Fmechanic%3Ftab%3Dservice"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/driver")
    })
    expect(router.state.location.search).toBe("")
    expect(
      screen.queryByRole("heading", { name: "Mechanik" }),
    ).not.toBeInTheDocument()
  })

  it("falls back to the role home for already authenticated visitors with an unsafe returnTo", async () => {
    mockAuthenticatedAs(testUser)
    const { router } = renderWithRouter(routes, {
      initialEntries: [
        `/login?returnTo=${encodeURIComponent("https://evil.example")}`,
      ],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/driver")
    })
    expect(router.state.location.search).toBe("")
  })

  it("returns to a safe returnTo after login with replace and preserves path and search", async () => {
    const user = userEvent.setup()
    server.use(
      http.post(apiUrl("/auth/login"), () =>
        HttpResponse.json(testAccessTokenResponse),
      ),
      http.get(apiUrl("/users/me"), () => HttpResponse.json(testUser)),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/driver?tab=trips&page=2"],
      withAuth: true,
    })

    await screen.findByRole("heading", { name: "Logowanie" })
    expect(router.state.location.pathname).toBe("/login")
    expect(
      new URLSearchParams(router.state.location.search).get("returnTo"),
    ).toBe("/driver?tab=trips&page=2")

    await submitLogin(user)

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/driver")
    })
    expect(router.state.location.search).toBe("?tab=trips&page=2")
    expect(router.state.historyAction).toBe("REPLACE")
    expect(
      screen.queryByRole("heading", { name: "Logowanie" }),
    ).not.toBeInTheDocument()
  })

  it("reads returnTo from a reloaded /login URL and returns to the target", async () => {
    const user = userEvent.setup()
    server.use(
      http.post(apiUrl("/auth/login"), () =>
        HttpResponse.json(testAccessTokenResponse),
      ),
      http.get(apiUrl("/users/me"), () => HttpResponse.json(testMechanicUser)),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/login?returnTo=%2Fmechanic%3Ftab%3Dservice"],
      withAuth: true,
    })

    await screen.findByRole("heading", { name: "Logowanie" })
    expect(
      new URLSearchParams(router.state.location.search).get("returnTo"),
    ).toBe("/mechanic?tab=service")

    await submitLogin(user, "anna.nowak@example.com")

    expect(
      await screen.findByRole("heading", { name: "Mechanik" }),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/mechanic")
    })
    expect(router.state.location.search).toBe("?tab=service")
    expect(router.state.historyAction).toBe("REPLACE")
  })

  it("allows a wrong-role returnTo after login and lets RequireRole resolve it to the role home", async () => {
    const user = userEvent.setup()
    server.use(
      http.post(apiUrl("/auth/login"), () =>
        HttpResponse.json(testAccessTokenResponse),
      ),
      http.get(apiUrl("/users/me"), () => HttpResponse.json(testUser)),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/login?returnTo=%2Fmechanic%3Ftab%3Dservice"],
      withAuth: true,
    })

    await submitLogin(user)

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/driver")
    })
    expect(router.state.location.search).toBe("")
    expect(router.state.historyAction).toBe("REPLACE")
    expect(
      screen.queryByRole("heading", { name: "Mechanik" }),
    ).not.toBeInTheDocument()
  })

  it.each([
    "https://evil.example",
    "http://evil.example/driver",
    "//evil.example",
    "///evil.example",
    "/\\evil.example",
    "/%5Cevil.example",
    "/%2F%2Fevil.example",
    "/%252F%252Fevil.example",
    "/%2e%2e//evil.example",
    "javascript:alert(1)",
    "driver",
    "/login",
    "/login?returnTo=%2Fadmin",
    "/login/",
    "/%6Cogin",
  ])(
    "rejects unsafe returnTo %s after login and falls back to the role home",
    async (unsafeReturnTo) => {
      const user = userEvent.setup()
      server.use(
        http.post(apiUrl("/auth/login"), () =>
          HttpResponse.json(testAccessTokenResponse),
        ),
        http.get(apiUrl("/users/me"), () => HttpResponse.json(testAdminUser)),
      )
      const { router } = renderWithRouter(routes, {
        initialEntries: [
          `/login?returnTo=${encodeURIComponent(unsafeReturnTo)}`,
        ],
        withAuth: true,
      })

      await submitLogin(user, "admin@example.com")

      expect(
        await screen.findByRole("heading", { name: "Administrator" }),
      ).toBeInTheDocument()
      await waitFor(() => {
        expect(router.state.location.pathname).toBe("/admin")
      })
      expect(router.state.location.search).toBe("")
      expect(router.state.historyAction).toBe("REPLACE")
    },
  )

  it("does not show an expired-session alert on a fresh anonymous visit to /login", async () => {
    renderWithRouter(routes, {
      initialEntries: ["/login"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Logowanie" }),
    ).toBeInTheDocument()
    expect(
      screen.queryByText("Sesja wygasła. Zaloguj się ponownie."),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("shows an expired-session alert and preserves returnTo when an active session expires", async () => {
    const store = createAuthSessionStore()
    let refreshCalls = 0
    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return refreshCalls === 1
          ? HttpResponse.json(testAccessTokenResponse)
          : unauthorizedResponse()
      }),
      http.get(apiUrl("/users/me"), () => HttpResponse.json(testUser)),
      http.get(apiUrl("/users/17"), () => unauthorizedResponse()),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/driver?tab=trips"],
      withAuth: true,
      authStore: store,
    })

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()

    await act(async () => {
      await expect(getUser(17)).rejects.toThrow()
    })

    expect(
      await screen.findByRole("heading", { name: "Logowanie" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Sesja wygasła. Zaloguj się ponownie.",
    )
    expect(router.state.location.pathname).toBe("/login")
    expect(
      new URLSearchParams(router.state.location.search).get("returnTo"),
    ).toBe("/driver?tab=trips")
    expect(router.state.historyAction).toBe("REPLACE")
  })

  it("redirects without returnTo or an expired alert after explicit logout", async () => {
    mockAuthenticatedAs(testUser)
    const store = createAuthSessionStore()
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/driver?tab=trips"],
      withAuth: true,
      authStore: store,
    })

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()

    await act(async () => {
      await store.logout()
    })

    expect(
      await screen.findByRole("heading", { name: "Logowanie" }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/login")
    expect(router.state.location.search).toBe("")
    expect(router.state.historyAction).toBe("REPLACE")
    expect(
      screen.queryByText("Sesja wygasła. Zaloguj się ponownie."),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })
})

describe("unknown routes", () => {
  it("renders NotFoundPage as a standalone public route outside the authenticated shell", async () => {
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/does-not-exist"],
      withAuth: true,
    })

    expect(
      await screen.findByText("Nie znaleziono strony."),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/does-not-exist")
    expect(
      screen.queryByRole("navigation", { name: "Nawigacja główna" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Logowanie" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Kierowca" }),
    ).not.toBeInTheDocument()
  })

  it("renders 404 for unknown nested paths even when authenticated", async () => {
    mockAuthenticatedAs(testUser)
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/driver/unknown"],
      withAuth: true,
    })

    expect(
      await screen.findByText("Nie znaleziono strony."),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/driver/unknown")
    expect(
      screen.queryByRole("navigation", { name: "Nawigacja główna" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Kierowca" }),
    ).not.toBeInTheDocument()
  })
})
