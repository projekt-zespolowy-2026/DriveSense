import { act, fireEvent, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import { getAccessToken } from "@/auth/token-store"
import { routes } from "@/route"
import { THEME_STORAGE_KEY } from "@/theme/theme"
import {
  TEST_API_BASE_URL,
  problemResponse,
  testAccessTokenResponse,
  testAdminUser,
  testMechanicUser,
  testUser,
  unauthorizedResponse,
  validationResponse,
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import { GENERIC_LOGIN_ERROR_MESSAGE } from "./login-errors"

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

async function renderLoginForm() {
  const rendered = renderWithRouter(routes, {
    initialEntries: ["/login"],
    withAuth: true,
  })
  await screen.findByRole("heading", { name: "Logowanie" })
  return rendered
}

describe("LoginPage", () => {
  it("validates required fields and email format without calling the API", async () => {
    const user = userEvent.setup()
    let loginCalls = 0
    server.use(
      http.post(apiUrl("/auth/login"), () => {
        loginCalls += 1
        return unauthorizedResponse()
      }),
    )
    await renderLoginForm()

    await user.click(screen.getByRole("button", { name: "Zaloguj się" }))

    expect(screen.getByText("Podaj adres e-mail.")).toBeInTheDocument()
    expect(screen.getByText("Podaj hasło.")).toBeInTheDocument()
    const email = screen.getByLabelText("E-mail")
    const password = screen.getByLabelText("Hasło")
    expect(email).toHaveAttribute("aria-invalid", "true")
    expect(email).toHaveAttribute("aria-describedby", "login-email-error")
    expect(password).toHaveAttribute("aria-invalid", "true")
    expect(password).toHaveAttribute("aria-describedby", "login-password-error")
    expect(loginCalls).toBe(0)

    await user.type(email, "bad-email")
    expect(screen.queryByText("Podaj adres e-mail.")).not.toBeInTheDocument()
    expect(email).not.toHaveAttribute("aria-invalid", "true")

    await user.type(password, "secret-pass")
    expect(screen.queryByText("Podaj hasło.")).not.toBeInTheDocument()
    expect(password).not.toHaveAttribute("aria-invalid", "true")

    await user.clear(email)
    await user.type(email, "not-an-email")
    await user.click(screen.getByRole("button", { name: "Zaloguj się" }))

    expect(
      await screen.findByText("Nieprawidłowy adres e-mail."),
    ).toBeInTheDocument()
    expect(email).toHaveAttribute("aria-invalid", "true")
    expect(loginCalls).toBe(0)
  })

  it("disables the form while submitting and prevents double submit", async () => {
    const user = userEvent.setup()
    let loginCalls = 0
    let loginBody: unknown
    const gate = deferred<Response>()
    server.use(
      http.post(apiUrl("/auth/login"), async ({ request }) => {
        loginCalls += 1
        loginBody = await request.json()
        return gate.promise
      }),
    )
    await renderLoginForm()

    const email = screen.getByLabelText("E-mail")
    const password = screen.getByLabelText("Hasło")
    await user.type(email, "jan.kowalski@example.com")
    await user.type(password, "secret-pass")
    await user.click(screen.getByRole("button", { name: "Zaloguj się" }))

    expect(
      await screen.findByRole("button", { name: "Logowanie…" }),
    ).toBeDisabled()
    expect(email).toBeDisabled()
    expect(password).toBeDisabled()
    expect(screen.getByRole("button", { name: "Logowanie…" })).toHaveAttribute(
      "aria-busy",
      "true",
    )

    const form = email.closest("form")
    expect(form).not.toBeNull()
    if (form) {
      fireEvent.submit(form)
      fireEvent.submit(form)
    }
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(loginCalls).toBe(1)
    expect(loginBody).toEqual({
      email: "jan.kowalski@example.com",
      password: "secret-pass",
    })

    await act(async () => {
      gate.resolve(unauthorizedResponse())
    })

    expect(
      await screen.findByText("Nieprawidłowy e-mail lub hasło."),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Zaloguj się" })).toBeEnabled()
    expect(email).toBeEnabled()
    expect(password).toBeEnabled()
  })

  it("shows a generic 401 message and sends short passwords to the backend", async () => {
    const user = userEvent.setup()
    let loginCalls = 0
    let loginBody: unknown
    server.use(
      http.post(apiUrl("/auth/login"), async ({ request }) => {
        loginCalls += 1
        loginBody = await request.json()
        return unauthorizedResponse()
      }),
    )
    await renderLoginForm()

    const email = screen.getByLabelText("E-mail")
    const password = screen.getByLabelText("Hasło")
    await user.type(email, "  jan.kowalski@example.com  ")
    await user.type(password, "abc")
    await user.click(screen.getByRole("button", { name: "Zaloguj się" }))

    expect(
      await screen.findByText("Nieprawidłowy e-mail lub hasło."),
    ).toBeInTheDocument()
    expect(loginCalls).toBe(1)
    expect(loginBody).toEqual({
      email: "jan.kowalski@example.com",
      password: "abc",
    })

    await user.type(password, "d")
    expect(
      screen.queryByText("Nieprawidłowy e-mail lub hasło."),
    ).not.toBeInTheDocument()
  })

  it("maps 422 field errors to the matching inputs", async () => {
    const user = userEvent.setup()
    server.use(
      http.post(apiUrl("/auth/login"), () =>
        validationResponse([
          {
            field: "email",
            code: "invalid_format",
            message: "Nieprawidłowy format adresu e-mail.",
          },
          {
            field: "password",
            code: "too_long",
            message: "Hasło jest zbyt długie.",
          },
        ]),
      ),
    )
    await renderLoginForm()

    const email = screen.getByLabelText("E-mail")
    const password = screen.getByLabelText("Hasło")
    await user.type(email, "jan.kowalski@example.com")
    await user.type(password, "secret-pass")
    await user.click(screen.getByRole("button", { name: "Zaloguj się" }))

    expect(
      await screen.findByText("Nieprawidłowy format adresu e-mail."),
    ).toBeInTheDocument()
    expect(screen.getByText("Hasło jest zbyt długie.")).toBeInTheDocument()
    expect(email).toHaveAttribute("aria-invalid", "true")
    expect(email).toHaveAttribute("aria-describedby", "login-email-error")
    expect(password).toHaveAttribute("aria-invalid", "true")
    expect(password).toHaveAttribute("aria-describedby", "login-password-error")
    expect(
      screen.queryByText(GENERIC_LOGIN_ERROR_MESSAGE),
    ).not.toBeInTheDocument()

    await user.type(email, "x")
    expect(
      screen.queryByText("Nieprawidłowy format adresu e-mail."),
    ).not.toBeInTheDocument()
    expect(email).not.toHaveAttribute("aria-invalid", "true")
    expect(screen.getByText("Hasło jest zbyt długie.")).toBeInTheDocument()
  })

  it("shows a generic fallback for unmapped 422 errors", async () => {
    const user = userEvent.setup()
    server.use(
      http.post(apiUrl("/auth/login"), () =>
        validationResponse([
          {
            field: "account",
            code: "invalid",
            message: "Błąd konta.",
          },
        ]),
      ),
    )
    await renderLoginForm()

    await user.type(screen.getByLabelText("E-mail"), "jan.kowalski@example.com")
    await user.type(screen.getByLabelText("Hasło"), "secret-pass")
    await user.click(screen.getByRole("button", { name: "Zaloguj się" }))

    expect(
      await screen.findByText(GENERIC_LOGIN_ERROR_MESSAGE),
    ).toBeInTheDocument()
  })

  it.each([
    ["network error", () => HttpResponse.error()],
    [
      "400",
      () =>
        problemResponse(
          400,
          "Bad Request",
          "urn:drivesense:problem:bad-request",
        ),
    ],
    [
      "500",
      () =>
        problemResponse(
          500,
          "Internal Server Error",
          "urn:drivesense:problem:internal",
        ),
    ],
  ])("shows a generic retry message on %s", async (_label, makeResponse) => {
    const user = userEvent.setup()
    server.use(
      http.post(apiUrl("/auth/login"), () => makeResponse()),
    )
    await renderLoginForm()

    await user.type(screen.getByLabelText("E-mail"), "jan.kowalski@example.com")
    await user.type(screen.getByLabelText("Hasło"), "secret-pass")
    await user.click(screen.getByRole("button", { name: "Zaloguj się" }))

    expect(
      await screen.findByText(GENERIC_LOGIN_ERROR_MESSAGE),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Zaloguj się" })).toBeEnabled()
  })

  it.each([
    ["driver", testUser, "/driver", "Kierowca"],
    ["mechanic", testMechanicUser, "/mechanic", "Mechanik"],
    ["admin", testAdminUser, "/admin", "Administrator"],
  ])(
    "logs in as %s and redirects to %s with replace",
    async (_role, expectedUser, homePath, heading) => {
      const user = userEvent.setup()
      let loginBody: unknown
      let meCalls = 0
      let meAuthorization: string | null = null
      server.use(
        http.post(apiUrl("/auth/login"), async ({ request }) => {
          loginBody = await request.json()
          return HttpResponse.json(testAccessTokenResponse)
        }),
        http.get(apiUrl("/users/me"), ({ request }) => {
          meCalls += 1
          meAuthorization = request.headers.get("Authorization")
          return HttpResponse.json(expectedUser)
        }),
      )
      const { router } = renderWithRouter(routes, {
        initialEntries: ["/login"],
        withAuth: true,
      })
      await screen.findByRole("heading", { name: "Logowanie" })

      await user.type(
        screen.getByLabelText("E-mail"),
        "jan.kowalski@example.com",
      )
      await user.type(screen.getByLabelText("Hasło"), "secret-pass")
      await user.click(screen.getByRole("button", { name: "Zaloguj się" }))

      expect(
        await screen.findByRole("heading", { name: heading }),
      ).toBeInTheDocument()
      expect(router.state.location.pathname).toBe(homePath)
      expect(router.state.historyAction).toBe("REPLACE")
      expect(getAccessToken()).toBe(testAccessTokenResponse.access_token)
      expect(meCalls).toBe(1)
      expect(meAuthorization).toBe(
        `Bearer ${testAccessTokenResponse.access_token}`,
      )
      expect(loginBody).toEqual({
        email: "jan.kowalski@example.com",
        password: "secret-pass",
      })
      expect(
        screen.queryByRole("heading", { name: "Logowanie" }),
      ).not.toBeInTheDocument()
    },
  )

  it("shows a checking state and redirects authenticated users without flashing the form", async () => {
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
      initialEntries: ["/login"],
      withAuth: true,
    })

    expect(screen.getByRole("status")).toHaveTextContent("Sprawdzanie sesji…")
    expect(
      screen.queryByRole("heading", { name: "Logowanie" }),
    ).not.toBeInTheDocument()
    expect(screen.queryByLabelText("E-mail")).not.toBeInTheDocument()

    await act(async () => {
      gate.resolve(HttpResponse.json(testAccessTokenResponse))
    })

    expect(
      await screen.findByRole("heading", { name: "Administrator" }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/admin")
    expect(router.state.historyAction).toBe("REPLACE")
    expect(refreshCalls).toBe(1)
    expect(
      screen.queryByRole("heading", { name: "Logowanie" }),
    ).not.toBeInTheDocument()
  })

  it("shows the login form when session bootstrap fails", async () => {
    server.use(
      http.post(apiUrl("/auth/refresh"), () => problemResponse(500)),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/login"],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Logowanie" }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/login")
    expect(screen.getByLabelText("E-mail")).toBeInTheDocument()
  })

  it("applies the saved theme on the login screen", async () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark")

    await renderLoginForm()

    expect(document.documentElement).toHaveClass("dark")
    expect(document.documentElement.style.colorScheme).toBe("dark")
  })
})
