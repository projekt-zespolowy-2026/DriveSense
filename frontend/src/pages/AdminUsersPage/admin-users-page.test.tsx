import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type { User, UserList } from "@/api/generated/model"
import {
  problemResponse,
  TEST_API_BASE_URL,
  testAdminUser,
  testMechanicUser,
  testUser,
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

function renderPage(initialEntry = "/admin/users") {
  return renderWithRouter(
    [{ path: "/admin/users", element: <AdminUsersPage /> }],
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
