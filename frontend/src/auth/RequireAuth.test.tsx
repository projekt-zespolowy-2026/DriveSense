import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router"
import { describe, expect, it, vi } from "vitest"

import { testUser } from "../test/mocks/handlers"
import { renderWithProviders } from "../test/render"
import { AuthContext, type AuthContextValue } from "./auth-context"
import { RequireAuth } from "./RequireAuth"

function renderGuard(
  overrides: Partial<AuthContextValue> & Pick<AuthContextValue, "status">,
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
        <MemoryRouter initialEntries={["/driver"]}>
          <Routes>
            <Route path="/login" element={<p>Strona logowania</p>} />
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

  it("redirects anonymous users to /login", async () => {
    renderGuard({ status: "anonymous", reason: "expired" })

    expect(await screen.findByText("Strona logowania")).toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Chroniona treść" }),
    ).not.toBeInTheDocument()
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
