import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes, useLocation } from "react-router"
import { describe, expect, it, vi } from "vitest"

import {
  testAdminUser,
  testMechanicUser,
  testUser,
} from "../test/mocks/handlers"
import { renderWithProviders } from "../test/render"
import { AuthContext, type AuthContextValue } from "./auth-context"
import { RequireRole } from "./RequireRole"

function LocationStub({ label }: { label: string }) {
  const location = useLocation()
  return (
    <div>
      <p>{label}</p>
      <output data-testid="location">
        {location.pathname}
        {location.search}
        {location.hash}
      </output>
    </div>
  )
}

function renderRoleGuard(
  overrides: Partial<AuthContextValue> & Pick<AuthContextValue, "status">,
  initialEntry = "/mechanic?tab=service",
) {
  const retry = vi.fn(async () => {})
  const value: AuthContextValue = {
    user: null,
    retry,
    login: vi.fn(async () => ({
      ok: false as const,
      error: new Error("not configured"),
    })),
    logout: vi.fn(async () => ({ ok: true as const })),
    ...overrides,
  }

  return {
    ...renderWithProviders(
      <AuthContext.Provider value={value}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/login" element={<LocationStub label="Logowanie" />} />
            <Route path="/driver" element={<LocationStub label="Kierowca" />} />
            <Route path="/admin" element={<LocationStub label="Administrator" />} />
            <Route
              path="/mechanic"
              element={
                <RequireRole role="mechanic">
                  <h1>Chroniona treść mechanika</h1>
                </RequireRole>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    ),
    retry: value.retry,
  }
}

describe("RequireRole", () => {
  it("shows an accessible checking state without protected content", () => {
    renderRoleGuard({ status: "checking" })

    expect(screen.getByRole("status")).toHaveTextContent("Sprawdzanie sesji…")
    expect(
      screen.queryByRole("heading", { name: "Chroniona treść mechanika" }),
    ).not.toBeInTheDocument()
  })

  it("shows the retry screen consistently on bootstrap error", async () => {
    const user = userEvent.setup()
    const retry = vi.fn(async () => {})
    renderRoleGuard({
      status: "error",
      error: new Error("network failure"),
      retry,
    })

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Nie udało się sprawdzić sesji",
    )
    expect(
      screen.queryByRole("heading", { name: "Chroniona treść mechanika" }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Spróbuj ponownie" }))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it("redirects anonymous users to login preserving returnTo when expired", async () => {
    renderRoleGuard({ status: "anonymous", reason: "expired" })

    expect(await screen.findByText("Logowanie")).toBeInTheDocument()
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/login?returnTo=%2Fmechanic%3Ftab%3Dservice",
    )
  })

  it("omits returnTo when anonymous due to logout", async () => {
    renderRoleGuard({ status: "anonymous", reason: "logout" })

    expect(await screen.findByText("Logowanie")).toBeInTheDocument()
    expect(screen.getByTestId("location")).toHaveTextContent("/login")
  })

  const wrongRoleCases: ReadonlyArray<
    readonly [typeof testUser, string, string]
  > = [
    [testUser, "/driver", "Kierowca"],
    [testAdminUser, "/admin", "Administrator"],
  ]

  it.each(wrongRoleCases)(
    "redirects a different role to its own home without protected content",
    async (user, expectedPath, expectedLabel) => {
      renderRoleGuard({ status: "authenticated", user })

      expect(await screen.findByText(expectedLabel)).toBeInTheDocument()
      expect(screen.getByTestId("location")).toHaveTextContent(expectedPath)
      expect(
        screen.queryByRole("heading", { name: "Chroniona treść mechanika" }),
      ).not.toBeInTheDocument()
    },
  )

  it("renders protected content for the matching role", () => {
    renderRoleGuard({ status: "authenticated", user: testMechanicUser })
    expect(
      screen.getByRole("heading", { name: "Chroniona treść mechanika" }),
    ).toBeInTheDocument()
  })
})
