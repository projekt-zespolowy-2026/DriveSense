import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type { User, UserList } from "@/api/generated/model"
import { AuthContext, type AuthContextValue } from "@/auth/auth-context"
import {
  problemResponse,
  TEST_API_BASE_URL,
  testAdminUser,
  testMechanicUser,
  testUser,
  validationResponse,
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import { AdminUsersPage } from "./admin-users-page"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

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

function createAuthValue(user: User = testAdminUser): AuthContextValue {
  return {
    status: "authenticated",
    user,
    retry: async () => {},
    login: async () => ({
      ok: false as const,
      error: new Error("not configured"),
    }),
    logout: async () => ({ ok: true as const }),
  }
}

function renderPage(
  initialEntry = "/admin/users",
  currentUser: User = testAdminUser,
) {
  return renderWithRouter(
    [
      {
        path: "/admin/users",
        element: (
          <AuthContext.Provider value={createAuthValue(currentUser)}>
            <AdminUsersPage />
          </AuthContext.Provider>
        ),
      },
    ],
    { initialEntries: [initialEntry] },
  )
}

describe("AdminUsersPage list", () => {
  it("renders users with role and status labels", async () => {
    const requests: URLSearchParams[] = []
    server.use(
      http.get(apiUrl("/users"), ({ request }) => {
        requests.push(new URL(request.url).searchParams)
        return HttpResponse.json({
          items: [
            testAdminUser,
            testUser,
            makeUser(21, {
              email: "disabled@example.com",
              role: "mechanic",
              status: "disabled",
            }),
          ],
          total: 3,
          limit: 20,
          offset: 0,
        } satisfies UserList)
      }),
    )
    renderPage()

    expect(
      await screen.findByRole("heading", { name: "Użytkownicy" }),
    ).toBeInTheDocument()
    const table = await screen.findByRole("table")
    const rows = within(table).getAllByRole("row")
    expect(rows).toHaveLength(4)
    expect(rows[1]).toHaveTextContent(testAdminUser.email)
    expect(rows[1]).toHaveTextContent("Administrator")
    expect(rows[1]).toHaveTextContent("Aktywny")
    expect(rows[2]).toHaveTextContent(testUser.email)
    expect(rows[2]).toHaveTextContent("Kierowca")
    expect(rows[3]).toHaveTextContent("disabled@example.com")
    expect(rows[3]).toHaveTextContent("Mechanik")
    expect(rows[3]).toHaveTextContent("Wyłączony")

    expect(screen.getByText("Wyświetlane 1–3 z 3")).toBeInTheDocument()
    expect(screen.getByText("Strona 1 z 1")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Poprzednia" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Następna" })).toBeDisabled()
    expect(requests).toHaveLength(1)
    expect(requests[0].get("limit")).toBe("20")
    expect(requests[0].get("offset")).toBe("0")
  })

  it("paginates with limit and offset and keeps the page in the URL", async () => {
    const offsets: string[] = []
    server.use(
      http.get(apiUrl("/users"), ({ request }) => {
        const url = new URL(request.url)
        const offset = Number(url.searchParams.get("offset") ?? 0)
        offsets.push(String(offset))
        const items =
          offset === 20
            ? Array.from({ length: 5 }, (_, index) =>
                makeUser(offset + index + 1),
              )
            : [makeUser(1)]
        return HttpResponse.json({
          items,
          total: 25,
          limit: 20,
          offset,
        } satisfies UserList)
      }),
    )
    const { router } = renderPage("/admin/users?page=2")

    expect(await screen.findByText("user21@example.com")).toBeInTheDocument()
    expect(screen.getByText("Wyświetlane 21–25 z 25")).toBeInTheDocument()
    expect(screen.getByText("Strona 2 z 2")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Następna" })).toBeDisabled()

    await userEvent.click(
      screen.getByRole("button", { name: "Poprzednia" }),
    )

    expect(await screen.findByText("user1@example.com")).toBeInTheDocument()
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
      http.get(apiUrl("/users"), ({ request }) => {
        offsets.push(new URL(request.url).searchParams.get("offset") ?? "")
        return HttpResponse.json({
          items: [testAdminUser],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies UserList)
      }),
    )
    renderPage("/admin/users?page=abc")

    expect(await screen.findByText(testAdminUser.email)).toBeInTheDocument()
    await waitFor(() => {
      expect(offsets).toEqual(["0"])
    })
  })

  it("shows the empty state when there are no users", async () => {
    server.use(
      http.get(apiUrl("/users"), () =>
        HttpResponse.json({
          items: [],
          total: 0,
          limit: 20,
          offset: 0,
        } satisfies UserList),
      ),
    )
    renderPage()

    expect(await screen.findByText("Brak użytkowników")).toBeInTheDocument()
    expect(
      screen.getByText("Nie znaleziono żadnych użytkowników do wyświetlenia."),
    ).toBeInTheDocument()
  })

  it("shows an out-of-range state and returns to the first page", async () => {
    const offsets: string[] = []
    server.use(
      http.get(apiUrl("/users"), ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get("offset"))
        offsets.push(String(offset))
        return HttpResponse.json({
          items: offset === 0 ? [makeUser(1)] : [],
          total: 25,
          limit: 20,
          offset,
        } satisfies UserList)
      }),
    )
    const { router } = renderPage("/admin/users?page=3")

    expect(
      await screen.findByText("Brak użytkowników na tej stronie"),
    ).toBeInTheDocument()
    expect(screen.getByText(/dostępne strony: 1–2/)).toBeInTheDocument()

    await userEvent.click(
      screen.getByRole("button", { name: "Przejdź do pierwszej strony" }),
    )

    expect(await screen.findByText("user1@example.com")).toBeInTheDocument()
    expect(router.state.location.search).toBe("")
    await waitFor(() => {
      expect(offsets).toEqual(["40", "0"])
    })
  })

  it("shows an error, retries and recovers", async () => {
    let calls = 0
    server.use(
      http.get(apiUrl("/users"), () => {
        calls += 1
        if (calls === 1) {
          return problemResponse(500)
        }
        return HttpResponse.json({
          items: [testMechanicUser],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies UserList)
      }),
    )
    renderPage()

    expect(
      await screen.findByText("Nie udało się wczytać użytkowników"),
    ).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole("button", { name: "Spróbuj ponownie" }),
    )

    expect(
      await screen.findByText(testMechanicUser.email),
    ).toBeInTheDocument()
    expect(calls).toBe(2)
  })
})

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

describe("AdminUsersPage create", () => {
  it("opens the create dialog, validates fields client-side and resets on cancel", async () => {
    const user = userEvent.setup()
    let postCalls = 0
    server.use(
      http.get(apiUrl("/users"), () =>
        HttpResponse.json({
          items: [testAdminUser],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies UserList),
      ),
      http.post(apiUrl("/users"), () => {
        postCalls += 1
        return problemResponse(500)
      }),
    )
    renderPage()
    await screen.findByText(testAdminUser.email)

    await user.click(
      screen.getByRole("button", { name: "Dodaj użytkownika" }),
    )
    let dialog = await screen.findByRole("dialog", {
      name: "Dodaj użytkownika",
    })
    expect(within(dialog).getByLabelText("Rola")).toHaveValue("driver")
    expect(
      within(dialog).getByText(
        "Co najmniej 12 znaków, maksymalnie 128 znaków.",
      ),
    ).toBeInTheDocument()

    await user.click(
      within(dialog).getByRole("button", { name: "Utwórz użytkownika" }),
    )
    expect(
      within(dialog).getByText("Podaj adres e-mail."),
    ).toBeInTheDocument()
    expect(within(dialog).getByText("Podaj hasło.")).toBeInTheDocument()
    expect(postCalls).toBe(0)

    await user.type(within(dialog).getByLabelText("E-mail"), "bad-email")
    await user.type(within(dialog).getByLabelText("Hasło"), "short")
    await user.click(
      within(dialog).getByRole("button", { name: "Utwórz użytkownika" }),
    )
    expect(
      within(dialog).getByText("Nieprawidłowy adres e-mail."),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText("Hasło musi mieć co najmniej 12 znaków."),
    ).toBeInTheDocument()
    expect(postCalls).toBe(0)

    await user.type(within(dialog).getByLabelText("E-mail"), "-fixed")
    expect(
      screen.queryByText("Nieprawidłowy adres e-mail."),
    ).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole("button", { name: "Anuluj" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })

    await user.click(
      screen.getByRole("button", { name: "Dodaj użytkownika" }),
    )
    dialog = await screen.findByRole("dialog", {
      name: "Dodaj użytkownika",
    })
    expect(within(dialog).getByLabelText("E-mail")).toHaveValue("")
    expect(within(dialog).getByLabelText("Hasło")).toHaveValue("")
    expect(within(dialog).getByLabelText("Rola")).toHaveValue("driver")
  })

  it("submits valid data, shows a toast, closes and refreshes the list", async () => {
    const user = userEvent.setup()
    const users = [testAdminUser]
    let receivedBody: unknown
    server.use(
      http.get(apiUrl("/users"), () =>
        HttpResponse.json({
          items: users,
          total: users.length,
          limit: 20,
          offset: 0,
        } satisfies UserList),
      ),
      http.post(apiUrl("/users"), async ({ request }) => {
        receivedBody = await request.json()
        const created = makeUser(42, {
          email: "new.user@example.com",
          role: "mechanic",
        })
        users.push(created)
        return HttpResponse.json(created, { status: 201 })
      }),
    )
    renderPage()
    await screen.findByText(testAdminUser.email)

    await user.click(
      screen.getByRole("button", { name: "Dodaj użytkownika" }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Dodaj użytkownika",
    })
    await user.type(
      within(dialog).getByLabelText("E-mail"),
      "  new.user@example.com ",
    )
    await user.type(
      within(dialog).getByLabelText("Hasło"),
      "correct-horse-battery",
    )
    await user.selectOptions(
      within(dialog).getByLabelText("Rola"),
      "mechanic",
    )
    expect(within(dialog).getByLabelText("Hasło")).toHaveAttribute(
      "type",
      "password",
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Utwórz użytkownika" }),
    )

    expect(await screen.findByText("Użytkownik utworzony")).toBeInTheDocument()
    expect(
      screen.getByText("Konto new.user@example.com zostało utworzone."),
    ).toBeInTheDocument()
    expect(receivedBody).toEqual({
      email: "new.user@example.com",
      password: "correct-horse-battery",
      role: "mechanic",
    })
    expect(await screen.findByText("new.user@example.com")).toBeInTheDocument()
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Dodaj użytkownika" }),
      ).not.toBeInTheDocument()
    })
  })

  it("moves to the page containing the new user after creation", async () => {
    const user = userEvent.setup()
    const users = Array.from({ length: 20 }, (_, index) =>
      makeUser(index + 1),
    )
    server.use(
      http.get(apiUrl("/users"), ({ request }) => {
        const url = new URL(request.url)
        const offset = Number(url.searchParams.get("offset") ?? 0)
        return HttpResponse.json({
          items: users.slice(offset, offset + 20),
          total: users.length,
          limit: 20,
          offset,
        } satisfies UserList)
      }),
      http.post(apiUrl("/users"), async ({ request }) => {
        const body = (await request.json()) as {
          email: string
          role: User["role"]
        }
        const created = makeUser(21, {
          email: body.email,
          role: body.role,
        })
        users.push(created)
        return HttpResponse.json(created, { status: 201 })
      }),
    )
    const { router } = renderPage()
    await screen.findByText("user1@example.com")

    await user.click(
      screen.getByRole("button", { name: "Dodaj użytkownika" }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Dodaj użytkownika",
    })
    await user.type(
      within(dialog).getByLabelText("E-mail"),
      "user21@example.com",
    )
    await user.type(
      within(dialog).getByLabelText("Hasło"),
      "correct-horse-battery",
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Utwórz użytkownika" }),
    )

    expect(await screen.findByText("user21@example.com")).toBeInTheDocument()
    expect(router.state.location.search).toBe("?page=2")
    expect(screen.getByText("Strona 2 z 2")).toBeInTheDocument()
  })

  it("maps a duplicate email conflict to the email field and keeps input", async () => {
    const user = userEvent.setup()
    let postCalls = 0
    server.use(
      http.get(apiUrl("/users"), () =>
        HttpResponse.json({
          items: [testAdminUser],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies UserList),
      ),
      http.post(apiUrl("/users"), () => {
        postCalls += 1
        return problemResponse(409, "Conflict")
      }),
    )
    renderPage()
    await screen.findByText(testAdminUser.email)

    await user.click(
      screen.getByRole("button", { name: "Dodaj użytkownika" }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Dodaj użytkownika",
    })
    const emailInput = within(dialog).getByLabelText("E-mail")
    await user.type(emailInput, "admin@example.com")
    await user.type(
      within(dialog).getByLabelText("Hasło"),
      "correct-horse-battery",
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Utwórz użytkownika" }),
    )

    expect(
      await within(dialog).findByText(
        "Istnieje już użytkownik z tym adresem e-mail.",
      ),
    ).toBeInTheDocument()
    expect(emailInput).toHaveValue("admin@example.com")
    expect(emailInput).toHaveAttribute("aria-invalid", "true")
    expect(postCalls).toBe(1)

    await user.type(emailInput, "x")
    expect(
      screen.queryByText("Istnieje już użytkownik z tym adresem e-mail."),
    ).not.toBeInTheDocument()
  })

  it("maps server validation errors to fields and keeps the dialog open", async () => {
    const user = userEvent.setup()
    server.use(
      http.get(apiUrl("/users"), () =>
        HttpResponse.json({
          items: [testAdminUser],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies UserList),
      ),
      http.post(apiUrl("/users"), () =>
        validationResponse([
          {
            field: "email",
            code: "value_error",
            message: "Invalid email address.",
          },
          {
            field: "password",
            code: "string_too_short",
            message: "String should have at least 12 characters",
          },
          {
            field: "role",
            code: "literal_error",
            message: "Input should be 'driver', 'mechanic' or 'admin'",
          },
        ]),
      ),
    )
    renderPage()
    await screen.findByText(testAdminUser.email)

    await user.click(
      screen.getByRole("button", { name: "Dodaj użytkownika" }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Dodaj użytkownika",
    })
    await user.type(
      within(dialog).getByLabelText("E-mail"),
      "valid@example.com",
    )
    await user.type(
      within(dialog).getByLabelText("Hasło"),
      "correct-horse-battery",
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Utwórz użytkownika" }),
    )

    expect(
      await within(dialog).findByText("Nieprawidłowy adres e-mail."),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText("Hasło musi mieć od 12 do 128 znaków."),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText("Wybierz poprawną rolę."),
    ).toBeInTheDocument()
    expect(screen.getByRole("dialog")).toBeInTheDocument()
  })

  it("shows a form alert for unexpected errors and preserves input", async () => {
    const user = userEvent.setup()
    server.use(
      http.get(apiUrl("/users"), () =>
        HttpResponse.json({
          items: [testAdminUser],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies UserList),
      ),
      http.post(apiUrl("/users"), () => problemResponse(500)),
    )
    renderPage()
    await screen.findByText(testAdminUser.email)

    await user.click(
      screen.getByRole("button", { name: "Dodaj użytkownika" }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Dodaj użytkownika",
    })
    await user.type(
      within(dialog).getByLabelText("E-mail"),
      "valid@example.com",
    )
    await user.type(
      within(dialog).getByLabelText("Hasło"),
      "correct-horse-battery",
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Utwórz użytkownika" }),
    )

    expect(
      await within(dialog).findByText("Nie udało się utworzyć użytkownika", {
        selector: "[data-slot='alert-title']",
      }),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText(
        "Nie udało się utworzyć użytkownika. Spróbuj ponownie.",
      ),
    ).toBeInTheDocument()
    expect(within(dialog).getByLabelText("E-mail")).toHaveValue(
      "valid@example.com",
    )
    expect(within(dialog).getByLabelText("Hasło")).toHaveValue(
      "correct-horse-battery",
    )
  })

  it("disables form controls while the create request is pending", async () => {
    const user = userEvent.setup()
    const pending = deferred<Response>()
    server.use(
      http.get(apiUrl("/users"), () =>
        HttpResponse.json({
          items: [testAdminUser],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies UserList),
      ),
      http.post(apiUrl("/users"), () => pending.promise),
    )
    renderPage()
    await screen.findByText(testAdminUser.email)

    await user.click(
      screen.getByRole("button", { name: "Dodaj użytkownika" }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Dodaj użytkownika",
    })
    await user.type(
      within(dialog).getByLabelText("E-mail"),
      "pending@example.com",
    )
    await user.type(
      within(dialog).getByLabelText("Hasło"),
      "correct-horse-battery",
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Utwórz użytkownika" }),
    )

    expect(
      within(dialog).getByRole("button", { name: "Utwórz użytkownika" }),
    ).toBeDisabled()
    expect(
      within(dialog).getByRole("button", { name: "Anuluj" }),
    ).toBeDisabled()
    expect(within(dialog).getByLabelText("E-mail")).toBeDisabled()

    pending.resolve(
      HttpResponse.json(
        makeUser(43, { email: "pending@example.com" }),
        { status: 201 },
      ),
    )

    expect(await screen.findByText("Użytkownik utworzony")).toBeInTheDocument()
  })
})
