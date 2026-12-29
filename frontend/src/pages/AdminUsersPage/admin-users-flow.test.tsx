import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type { User, UserList } from "@/api/generated/model"
import { routes } from "@/route"
import {
  TEST_API_BASE_URL,
  testAccessTokenResponse,
  testAdminUser,
  testUser,
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

function mockAuthenticatedAs(user: User) {
  server.use(
    http.post(apiUrl("/auth/refresh"), () =>
      HttpResponse.json(testAccessTokenResponse),
    ),
    http.get(apiUrl("/users/me"), () => HttpResponse.json(user)),
  )
}

describe("admin users flow", () => {
  it("creates a user, changes the role and disables the account with confirmation", async () => {
    const user = userEvent.setup()
    mockAuthenticatedAs(testAdminUser)
    const users: User[] = [{ ...testAdminUser }, { ...testUser }]
    let nextId = 40

    server.use(
      http.get(apiUrl("/users"), ({ request }) => {
        const url = new URL(request.url)
        const limit = Number(url.searchParams.get("limit") ?? 20)
        const offset = Number(url.searchParams.get("offset") ?? 0)
        return HttpResponse.json({
          items: users.slice(offset, offset + limit),
          total: users.length,
          limit,
          offset,
        } satisfies UserList)
      }),
      http.post(apiUrl("/users"), async ({ request }) => {
        const body = (await request.json()) as {
          email: string
          role: User["role"]
        }
        const created: User = {
          id: nextId,
          email: body.email,
          role: body.role,
          status: "active",
          created_at: "2026-12-29T10:00:00Z",
        }
        nextId += 1
        users.push(created)
        return HttpResponse.json(created, { status: 201 })
      }),
      http.patch(apiUrl("/users/:id"), async ({ request, params }) => {
        const body = (await request.json()) as {
          role?: User["role"]
          status?: User["status"]
        }
        const index = users.findIndex(
          (item) => item.id === Number(params.id),
        )
        users[index] = { ...users[index], ...body }
        return HttpResponse.json(users[index])
      }),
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
    expect(await screen.findByText(testUser.email)).toBeInTheDocument()

    const nav = screen.getByRole("navigation", {
      name: "Nawigacja główna",
    })
    expect(
      within(nav).getByRole("link", { name: "Użytkownicy" }),
    ).toHaveAttribute("aria-current", "page")

    await user.click(
      screen.getByRole("button", { name: "Dodaj użytkownika" }),
    )
    const createDialog = await screen.findByRole("dialog", {
      name: "Dodaj użytkownika",
    })
    await user.type(
      within(createDialog).getByLabelText("E-mail"),
      "nowy@example.com",
    )
    await user.type(
      within(createDialog).getByLabelText("Hasło"),
      "bezpieczne-haslo",
    )
    await user.selectOptions(
      within(createDialog).getByLabelText("Rola"),
      "mechanic",
    )
    await user.click(
      within(createDialog).getByRole("button", {
        name: "Utwórz użytkownika",
      }),
    )

    expect(await screen.findByText("Użytkownik utworzony")).toBeInTheDocument()
    expect(await screen.findByText("nowy@example.com")).toBeInTheDocument()
    const newRow = screen.getByText("nowy@example.com").closest("tr")
    if (!newRow) {
      throw new Error("New user row not found")
    }
    expect(within(newRow).getByText("Mechanik")).toBeInTheDocument()
    expect(within(newRow).getByText("Aktywny")).toBeInTheDocument()

    await user.click(
      screen.getByRole("button", {
        name: "Edytuj użytkownika nowy@example.com",
      }),
    )
    let editDialog = await screen.findByRole("dialog", {
      name: "Edytuj użytkownika",
    })
    await user.selectOptions(
      within(editDialog).getByLabelText("Rola"),
      "admin",
    )
    await user.click(
      within(editDialog).getByRole("button", { name: "Zapisz" }),
    )
    expect(await screen.findByText("Użytkownik zaktualizowany")).toBeInTheDocument()
    await waitFor(() => {
      expect(within(newRow).getByText("Administrator")).toBeInTheDocument()
    })

    await user.click(
      screen.getByRole("button", {
        name: "Edytuj użytkownika nowy@example.com",
      }),
    )
    editDialog = await screen.findByRole("dialog", {
      name: "Edytuj użytkownika",
    })
    await user.selectOptions(
      within(editDialog).getByLabelText("Status"),
      "disabled",
    )
    await user.click(
      within(editDialog).getByRole("button", { name: "Zapisz" }),
    )
    const confirmDialog = await screen.findByRole("dialog", {
      name: "Wyłączyć konto?",
    })
    await user.click(
      within(confirmDialog).getByRole("button", { name: "Wyłącz konto" }),
    )

    await waitFor(() => {
      expect(within(newRow).getByText("Wyłączony")).toBeInTheDocument()
    })
    expect(users.find((item) => item.email === "nowy@example.com")).toMatchObject({
      role: "admin",
      status: "disabled",
    })
  })
})
