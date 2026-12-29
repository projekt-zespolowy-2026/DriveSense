import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { MemoryRouter, Route, Routes } from "react-router"
import { describe, expect, it, vi } from "vitest"

import type { User } from "@/api/generated/model"
import { AuthContext, type AuthContextValue } from "@/auth/auth-context"
import type { LogoutResult } from "@/auth/session-store"
import { getAccessToken } from "@/auth/token-store"
import { routes } from "@/route"
import { THEME_STORAGE_KEY } from "@/theme/theme"
import { installMatchMediaMock } from "@/test/match-media"
import {
  TEST_API_BASE_URL,
  problemResponse,
  testAccessTokenResponse,
  testAdminUser,
  testMechanicUser,
  testUser,
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithProviders, renderWithRouter } from "@/test/render"

import { RootLayout } from "./root-layout"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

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

function createAuthContextValue(
  user: User,
  logout: AuthContextValue["logout"] = vi.fn(
    async (): Promise<LogoutResult> => ({ ok: true }),
  ),
): AuthContextValue {
  return {
    status: "authenticated",
    user,
    retry: vi.fn(async () => {}),
    login: vi.fn(async () => ({
      ok: false as const,
      error: new Error("not configured"),
    })),
    logout,
  }
}

function renderShellWithAuth(
  logout: AuthContextValue["logout"],
  user: User = testUser,
) {
  const value = createAuthContextValue(user, logout)

  return renderWithProviders(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={["/driver"]}>
        <Routes>
          <Route path="/driver" element={<RootLayout />}>
            <Route index element={<h1>Kierowca</h1>} />
          </Route>
          <Route path="/login" element={<h1>Logowanie</h1>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

const roleCases: ReadonlyArray<{
  role: string
  path: string
  heading: string
  label: string
  navLabel: string
  navItems: ReadonlyArray<{ label: string; href: string }>
  user: User
}> = [
  {
    role: "driver",
    path: "/driver",
    heading: "Kierowca",
    label: "Kierowca",
    navLabel: "Panel kierowcy",
    navItems: [
      { label: "Panel kierowcy", href: "/driver" },
      { label: "Trasy", href: "/driver/trips" },
    ],
    user: testUser,
  },
  {
    role: "mechanic",
    path: "/mechanic",
    heading: "Mechanik",
    label: "Mechanik",
    navLabel: "Panel mechanika",
    navItems: [
      { label: "Panel mechanika", href: "/mechanic" },
      { label: "Trasy", href: "/mechanic/trips" },
      { label: "Katalog DTC", href: "/mechanic/dtc" },
    ],
    user: testMechanicUser,
  },
  {
    role: "admin",
    path: "/admin",
    heading: "Administrator",
    label: "Administrator",
    navLabel: "Panel administratora",
    navItems: [
      { label: "Panel administratora", href: "/admin" },
      { label: "Użytkownicy", href: "/admin/users" },
      { label: "Pojazdy", href: "/admin/vehicles" },
      { label: "Urządzenia", href: "/admin/devices" },
    ],
    user: testAdminUser,
  },
]

describe("authenticated role shell", () => {
  it("renders the skip link and main landmark", async () => {
    mockAuthenticatedAs(testUser)
    renderWithRouter(routes, {
      initialEntries: ["/driver"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Przejdź do treści" }),
    ).toHaveAttribute("href", "#content")
    expect(screen.getByRole("main")).toHaveAttribute("id", "content")
  })

  it.each(roleCases)(
    "renders only the $role navigation and points the brand link to the role home",
    async ({ role, path, heading, label, navItems, user }) => {
      mockAuthenticatedAs(user)
      renderWithRouter(routes, {
        initialEntries: [path],
        withAuth: true,
      })

      expect(
        await screen.findByRole("heading", { name: heading }),
      ).toBeInTheDocument()

      expect(screen.getByRole("link", { name: "DriveSense" })).toHaveAttribute(
        "href",
        path,
      )

      const nav = screen.getByRole("navigation", {
        name: "Nawigacja główna",
      })
      const navLinks = within(nav).getAllByRole("link")
      expect(navLinks).toHaveLength(navItems.length)
      navItems.forEach((item, index) => {
        expect(navLinks[index]).toHaveTextContent(item.label)
        expect(navLinks[index]).toHaveAttribute("href", item.href)
        if (index === 0) {
          expect(navLinks[index]).toHaveAttribute("aria-current", "page")
        } else {
          expect(navLinks[index]).not.toHaveAttribute("aria-current")
        }
      })
      if (role === "admin") {
        expect(
          screen.queryByRole("link", { name: "Trasy" }),
        ).not.toBeInTheDocument()
      }

      for (const other of roleCases.filter((item) => item.path !== path)) {
        expect(
          screen.queryByRole("link", { name: other.navLabel }),
        ).not.toBeInTheDocument()
      }

      expect(
        screen.queryByRole("link", { name: "Strona główna" }),
      ).not.toBeInTheDocument()
      expect(
        screen.queryByRole("link", { name: "Logowanie" }),
      ).not.toBeInTheDocument()
      expect(
        screen.queryByRole("button", { name: "Logowanie" }),
      ).not.toBeInTheDocument()
      for (const oldLabel of ["Kierowca", "Mechanik", "Administrator"]) {
        expect(
          screen.queryByRole("link", { name: oldLabel }),
        ).not.toBeInTheDocument()
      }

      const trigger = screen.getByRole("button", {
        name: `Menu konta: ${user.email} (${label})`,
      })
      expect(trigger).toHaveTextContent(user.email)
      expect(trigger).toHaveTextContent(label)
    },
  )

  it.each(roleCases)(
    "shows the $role email, role label, and logout item in the desktop account menu",
    async ({ path, heading, label, user }) => {
      const eventUser = userEvent.setup()
      mockAuthenticatedAs(user)
      renderWithRouter(routes, {
        initialEntries: [path],
        withAuth: true,
      })

      expect(
        await screen.findByRole("heading", { name: heading }),
      ).toBeInTheDocument()

      const trigger = screen.getByRole("button", {
        name: `Menu konta: ${user.email} (${label})`,
      })
      expect(trigger).toHaveAttribute("aria-haspopup", "menu")
      expect(trigger).toHaveAttribute("aria-expanded", "false")

      await eventUser.click(trigger)

      const menu = await screen.findByRole("menu", {
        name: `Menu konta: ${user.email} (${label})`,
      })
      expect(trigger).toHaveAttribute("aria-expanded", "true")
      expect(within(menu).getByText(user.email)).toBeInTheDocument()
      expect(within(menu).getByText(label)).toBeInTheDocument()
      expect(
        within(menu).getByRole("menuitem", { name: "Wyloguj" }),
      ).toBeInTheDocument()
    },
  )

  it("opens the desktop account menu from the keyboard and closes it on Escape", async () => {
    const eventUser = userEvent.setup()
    mockAuthenticatedAs(testUser)
    renderWithRouter(routes, {
      initialEntries: ["/driver"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()

    const trigger = screen.getByRole("button", {
      name: `Menu konta: ${testUser.email} (Kierowca)`,
    })

    trigger.focus()
    expect(trigger).toHaveFocus()
    await eventUser.keyboard("{Enter}")

    expect(await screen.findByRole("menu")).toBeInTheDocument()
    expect(screen.getByRole("menuitem", { name: "Wyloguj" })).toBeInTheDocument()

    await eventUser.keyboard("{Escape}")

    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument()
    })
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(trigger).toHaveFocus()

    await eventUser.keyboard("{ArrowDown}")

    expect(await screen.findByRole("menu")).toBeInTheDocument()
    await eventUser.keyboard("{Escape}")
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument()
    })
  })

  it("opens the mobile sheet with role nav and account info and closes it after navigation or Escape", async () => {
    const eventUser = userEvent.setup()
    mockAuthenticatedAs(testUser)
    renderWithRouter(routes, {
      initialEntries: ["/driver"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()

    await eventUser.click(screen.getByRole("button", { name: "Otwórz menu" }))

    const dialog = await screen.findByRole("dialog", { name: "Nawigacja" })
    const nav = within(dialog).getByRole("navigation", {
      name: "Nawigacja główna",
    })
    const navLink = within(nav).getByRole("link", { name: "Panel kierowcy" })
    expect(navLink).toHaveAttribute("href", "/driver")
    expect(navLink).toHaveAttribute("aria-current", "page")
    const tripsLink = within(nav).getByRole("link", { name: "Trasy" })
    expect(tripsLink).toHaveAttribute("href", "/driver/trips")
    expect(tripsLink).not.toHaveAttribute("aria-current")
    expect(within(nav).getAllByRole("link")).toHaveLength(2)
    expect(within(dialog).getByText(testUser.email)).toBeInTheDocument()
    expect(within(dialog).getByText("Kierowca")).toBeInTheDocument()
    expect(
      within(dialog).getByRole("button", { name: "Wyloguj" }),
    ).toBeInTheDocument()

    await eventUser.click(navLink)

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(
      screen.getByRole("button", { name: "Otwórz menu" }),
    ).toBeInTheDocument()

    await eventUser.click(screen.getByRole("button", { name: "Otwórz menu" }))
    expect(await screen.findByRole("dialog")).toBeInTheDocument()

    await eventUser.keyboard("{Escape}")

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
  })

  it.each([
    ["driver", "/driver/trips/42", "Panel kierowcy", testUser],
    ["mechanic", "/mechanic/trips/42", "Panel mechanika", testMechanicUser],
  ] as const)(
    "keeps the Trasy navigation item active on nested %s trip routes",
    (role, initialEntry, homeLabel, user) => {
      renderWithProviders(
        <AuthContext.Provider value={createAuthContextValue(user)}>
          <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
              <Route path={`/${role}`} element={<RootLayout />}>
                <Route
                  path="trips/:tripId"
                  element={<h1>Szczegóły trasy</h1>}
                />
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>,
      )

      expect(
        screen.getByRole("heading", { name: "Szczegóły trasy" }),
      ).toBeInTheDocument()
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

  it("keeps the Katalog DTC navigation item active on mechanic DTC routes", () => {
    renderWithProviders(
      <AuthContext.Provider
        value={createAuthContextValue(testMechanicUser)}
      >
        <MemoryRouter initialEntries={["/mechanic/dtc/P0115"]}>
          <Routes>
            <Route path="/mechanic" element={<RootLayout />}>
              <Route path="dtc/:code" element={<h1>Kod DTC</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    expect(
      screen.getByRole("heading", { name: "Kod DTC" }),
    ).toBeInTheDocument()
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
})

describe("logout", () => {
  it("logs out from the desktop menu, clears the local session and query cache, and navigates to /login without returnTo", async () => {
    const eventUser = userEvent.setup()
    let logoutCalls = 0
    mockAuthenticatedAs(testAdminUser)
    server.use(
      http.post(apiUrl("/auth/logout"), ({ request }) => {
        logoutCalls += 1
        expect(request.method).toBe("POST")
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { router, queryClient } = renderWithRouter(routes, {
      initialEntries: ["/admin?section=users"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Administrator" }),
    ).toBeInTheDocument()
    expect(getAccessToken()).toBe(testAccessTokenResponse.access_token)
    queryClient.setQueryData(["private"], { secret: true })

    await eventUser.click(
      screen.getByRole("button", {
        name: `Menu konta: ${testAdminUser.email} (Administrator)`,
      }),
    )
    await eventUser.click(
      await screen.findByRole("menuitem", { name: "Wyloguj" }),
    )

    expect(
      await screen.findByRole("heading", { name: "Logowanie" }),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(logoutCalls).toBe(1)
    })
    expect(getAccessToken()).toBeNull()
    expect(queryClient.getQueryData(["private"])).toBeUndefined()
    expect(router.state.location.pathname).toBe("/login")
    expect(router.state.location.search).toBe("")
    expect(router.state.historyAction).toBe("REPLACE")
    expect(
      screen.queryByText("Sesja wygasła. Zaloguj się ponownie."),
    ).not.toBeInTheDocument()
  })

  it("still clears local state and shows a single error toast when logout API fails", async () => {
    const eventUser = userEvent.setup()
    let logoutCalls = 0
    mockAuthenticatedAs(testMechanicUser)
    server.use(
      http.post(apiUrl("/auth/logout"), () => {
        logoutCalls += 1
        return problemResponse(500)
      }),
    )
    const { router, queryClient } = renderWithRouter(routes, {
      initialEntries: ["/mechanic?tab=service"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Mechanik" }),
    ).toBeInTheDocument()
    queryClient.setQueryData(["private"], { secret: true })

    await eventUser.click(screen.getByRole("button", { name: "Otwórz menu" }))
    const dialog = await screen.findByRole("dialog")
    await eventUser.click(
      within(dialog).getByRole("button", { name: "Wyloguj" }),
    )

    expect(
      await screen.findByRole("heading", { name: "Logowanie" }),
    ).toBeInTheDocument()
    expect(
      await screen.findByText("Nie udało się wylogować na serwerze"),
    ).toBeInTheDocument()
    expect(
      screen.getByText("Sesja lokalna została wyczyszczona."),
    ).toBeInTheDocument()
    expect(
      screen.getAllByText("Nie udało się wylogować na serwerze"),
    ).toHaveLength(1)
    expect(
      screen.getAllByText("Sesja lokalna została wyczyszczona."),
    ).toHaveLength(1)
    await waitFor(() => {
      expect(logoutCalls).toBe(1)
    })
    expect(getAccessToken()).toBeNull()
    expect(queryClient.getQueryData(["private"])).toBeUndefined()
    expect(
      screen.queryByRole("dialog", { name: "Nawigacja" }),
    ).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/login")
    expect(router.state.location.search).toBe("")
    expect(router.state.historyAction).toBe("REPLACE")
  })

  it("shows a pending state in the desktop menu and prevents duplicate logout calls", async () => {
    const eventUser = userEvent.setup()
    const gate = deferred<LogoutResult>()
    const logout = vi.fn(() => gate.promise)
    renderShellWithAuth(logout)

    expect(screen.getByRole("heading", { name: "Kierowca" })).toBeInTheDocument()

    await eventUser.click(
      screen.getByRole("button", {
        name: `Menu konta: ${testUser.email} (Kierowca)`,
      }),
    )
    await eventUser.click(
      await screen.findByRole("menuitem", { name: "Wyloguj" }),
    )

    expect(logout).toHaveBeenCalledTimes(1)
    const pendingItem = screen.getByRole("menuitem", {
      name: "Wylogowywanie…",
    })
    expect(pendingItem).toHaveAttribute("aria-disabled", "true")
    expect(
      screen.getByRole("button", {
        name: `Menu konta: ${testUser.email} (Kierowca)`,
      }),
    ).toBeDisabled()

    fireEvent.click(pendingItem)
    expect(logout).toHaveBeenCalledTimes(1)

    await act(async () => {
      gate.resolve({ ok: true })
    })

    expect(
      await screen.findByRole("heading", { name: "Logowanie" }),
    ).toBeInTheDocument()
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it("shows a pending state in the mobile sheet and prevents duplicate logout calls", async () => {
    const eventUser = userEvent.setup()
    const gate = deferred<LogoutResult>()
    const logout = vi.fn(() => gate.promise)
    renderShellWithAuth(logout)

    expect(screen.getByRole("heading", { name: "Kierowca" })).toBeInTheDocument()

    await eventUser.click(screen.getByRole("button", { name: "Otwórz menu" }))
    const dialog = await screen.findByRole("dialog")
    await eventUser.click(
      within(dialog).getByRole("button", { name: "Wyloguj" }),
    )

    expect(logout).toHaveBeenCalledTimes(1)
    const pendingButton = within(dialog).getByRole("button", {
      name: "Wylogowywanie…",
    })
    expect(pendingButton).toBeDisabled()
    expect(pendingButton).toHaveAttribute("aria-busy", "true")

    fireEvent.click(pendingButton)
    expect(logout).toHaveBeenCalledTimes(1)

    await act(async () => {
      gate.resolve({ ok: true })
    })

    expect(
      await screen.findByRole("heading", { name: "Logowanie" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(logout).toHaveBeenCalledTimes(1)
  })
})

describe("RootLayout theme toggle", () => {
  it("switches the theme from the header and persists the choice", async () => {
    installMatchMediaMock({ reducedMotion: true })
    const user = userEvent.setup()
    renderShellWithAuth(vi.fn(async () => ({ ok: true as const })))

    const toggle = screen.getByRole("button", {
      name: "Przełącz na motyw ciemny",
    })
    expect(toggle.closest("header")).not.toBeNull()
    expect(toggle).toHaveTextContent("")

    await user.click(toggle)

    const darkToggle = screen.getByRole("button", {
      name: "Przełącz na motyw jasny",
    })
    expect(document.documentElement).toHaveClass("dark")
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark")

    await user.click(darkToggle)

    expect(document.documentElement).not.toHaveClass("dark")
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light")
    expect(
      screen.getByRole("button", { name: "Przełącz na motyw ciemny" }),
    ).toBeInTheDocument()
  })
})
