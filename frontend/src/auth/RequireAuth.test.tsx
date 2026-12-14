import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes, useLocation } from "react-router"
import { describe, expect, it, vi } from "vitest"

import { testUser } from "../test/mocks/handlers"
import { renderWithProviders } from "../test/render"
import { AuthContext, type AuthContextValue } from "./auth-context"
import { RequireAuth } from "./RequireAuth"

function LoginStub() {
  const location = useLocation()
  return (
    <div>
      <p>Strona logowania</p>
      <output data-testid="login-search">{location.search}</output>
    </div>
  )
}

function renderGuard(
  overrides: Partial<AuthContextValue> & Pick<AuthContextValue, "status">,
  initialEntry = "/driver",
) {
  const retry = vi.fn(async () => {})
  const login = vi.fn(async () => ({
    ok: false as const,
    error: new Error("not configured"),
  }))
  const logout = vi.fn(async () => ({ ok: true as const }))
  const value: AuthContextValue = {
    user: null,
    retry,
    login,
    logout,
    ...overrides,
  }

  return {
    ...renderWithProviders(
      <AuthContext.Provider value={value}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/login" element={<LoginStub />} />
            <Route
              path="/driver"
              element={
                <RequireAuth>
                  <h1>Chroniona treść</h1>
                </RequireAuth>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    ),
    retry: value.retry,
  }
}

describe("RequireAuth", () => {
  it("shows an accessible checking state without protected content", () => {
    renderGuard({ status: "checking" })

    expect(screen.getByRole("status")).toHaveTextContent("Sprawdzanie sesji…")
    expect(
      screen.queryByRole("heading", { name: "Chroniona treść" }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText("Strona logowania")).not.toBeInTheDocument()
  })

  it("redirects anonymous users to /login with the current location as returnTo", async () => {
    renderGuard({ status: "anonymous" }, "/driver?tab=trips#details")

    expect(await screen.findByText("Strona logowania")).toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Chroniona treść" }),
    ).not.toBeInTheDocument()
    expect(screen.getByTestId("login-search")).toHaveTextContent(
      "?returnTo=%2Fdriver%3Ftab%3Dtrips%23details",
    )
  })

  it("keeps returnTo when the session expired", async () => {
    renderGuard({ status: "anonymous", reason: "expired" })

    expect(await screen.findByText("Strona logowania")).toBeInTheDocument()
    expect(screen.getByTestId("login-search")).toHaveTextContent(
      "?returnTo=%2Fdriver",
    )
  })

  it("does not add returnTo after explicit logout", async () => {
    renderGuard({ status: "anonymous", reason: "logout" })

    expect(await screen.findByText("Strona logowania")).toBeInTheDocument()
    expect(screen.getByTestId("login-search")).toHaveTextContent("")
  })

  it("renders protected children for authenticated users", () => {
    renderGuard({ status: "authenticated", user: testUser })

    expect(
      screen.getByRole("heading", { name: "Chroniona treść" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
    expect(screen.queryByText("Strona logowania")).not.toBeInTheDocument()
  })

  it("shows an accessible retry screen on error and retries bootstrap", async () => {
    const user = userEvent.setup()
    const retry = vi.fn(async () => {})
    renderGuard({
      status: "error",
      error: new Error("network failure"),
      retry,
    })

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Nie udało się sprawdzić sesji",
    )
    expect(screen.queryByText("Strona logowania")).not.toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Chroniona treść" }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Spróbuj ponownie" }))

    expect(retry).toHaveBeenCalledTimes(1)
  })
})
