import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type { User, UserList } from "@/api/generated/model"
import { AuthContext, type AuthContextValue } from "@/auth/auth-context"
import {
  LAST_ADMIN_ERROR,
  OWN_ACCOUNT_ERROR,
  USER_NOT_FOUND_ERROR,
} from "./user-errors"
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

function renderPage(currentUser: User = testAdminUser) {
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
    { initialEntries: ["/admin/users"] },
  )
}

function rowFor(email: string): HTMLElement {
  const row = screen.getByText(email).closest("tr")
  if (!row) {
    throw new Error(`Row for ${email} not found`)
  }
  return row
}

function mockStatefulUsers(initialUsers: User[]) {
  const users = initialUsers.map((user) => ({ ...user }))
  const patches: Array<{
    url: string
    body: unknown
  }> = []
  let listCalls = 0

  server.use(
    http.get(apiUrl("/users"), ({ request }) => {
      listCalls += 1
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
    http.patch(apiUrl("/users/:id"), async ({ request, params }) => {
      const body = (await request.json()) as { role?: User["role"]; status?: User["status"] }
      patches.push({ url: String(params.id), body })
      const index = users.findIndex((user) => user.id === Number(params.id))
      if (index < 0) {
        return problemResponse(404)
      }
      users[index] = { ...users[index], ...body }
      return HttpResponse.json(users[index])
    }),
  )

  return {
    users,
    patches,
    getListCalls: () => listCalls,
  }
}

describe("AdminUsersPage edit", () => {
  it("disables editing the current admin's own row with an explanation", async () => {
    mockStatefulUsers([testAdminUser, testUser])
    renderPage()

    const ownButton = await screen.findByRole("button", {
      name: `Edytuj użytkownika ${testAdminUser.email}`,
    })
    expect(ownButton).toBeDisabled()
    expect(ownButton).toHaveAccessibleDescription(
      "Nie możesz edytować własnego konta",
    )
    expect(
      screen.getByRole("button", {
        name: `Edytuj użytkownika ${testUser.email}`,
      }),
    ).toBeEnabled()
  })

  it("changes a role directly with a delta PATCH and refreshes the list", async () => {
    const user = userEvent.setup()
    const mock = mockStatefulUsers([testAdminUser, testUser])
    renderPage()
    await screen.findByText(testUser.email)

    await user.click(
      screen.getByRole("button", {
        name: `Edytuj użytkownika ${testUser.email}`,
      }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Edytuj użytkownika",
    })
    expect(within(dialog).getByLabelText("Rola")).toHaveValue("driver")
    expect(within(dialog).getByLabelText("Status")).toHaveValue("active")
    expect(
      within(dialog).getByText(/unieważnia bieżący token dostępowy/),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole("button", { name: "Zapisz" }),
    ).toBeDisabled()

    await user.selectOptions(within(dialog).getByLabelText("Rola"), "mechanic")
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(await screen.findByText("Użytkownik zaktualizowany")).toBeInTheDocument()
    expect(
      screen.getByText(
        `Rola użytkownika ${testUser.email} została zmieniona.`,
      ),
    ).toBeInTheDocument()
    expect(mock.patches).toEqual([
      { url: String(testUser.id), body: { role: "mechanic" } },
    ])
    await waitFor(() => {
      expect(rowFor(testUser.email)).toHaveTextContent("Mechanik")
    })
    expect(
      screen.queryByRole("dialog", { name: "Edytuj użytkownika" }),
    ).not.toBeInTheDocument()
  })

  it("requires confirmation to disable, returns on cancel and sends the update after confirming", async () => {
    const user = userEvent.setup()
    const mock = mockStatefulUsers([testAdminUser, testUser])
    renderPage()
    await screen.findByText(testUser.email)

    await user.click(
      screen.getByRole("button", {
        name: `Edytuj użytkownika ${testUser.email}`,
      }),
    )
    let dialog = await screen.findByRole("dialog", {
      name: "Edytuj użytkownika",
    })
    await user.selectOptions(
      within(dialog).getByLabelText("Status"),
      "disabled",
    )
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    const confirm = await screen.findByRole("dialog", {
      name: "Wyłączyć konto?",
    })
    expect(confirm).toHaveTextContent(testUser.email)
    expect(confirm).toHaveTextContent(/straci dostęp do panelu/)
    expect(confirm).toHaveTextContent("Status: Aktywny → Wyłączony")
    expect(mock.patches).toHaveLength(0)

    await user.click(within(confirm).getByRole("button", { name: "Anuluj" }))
    dialog = await screen.findByRole("dialog", {
      name: "Edytuj użytkownika",
    })
    expect(within(dialog).getByLabelText("Status")).toHaveValue("disabled")
    expect(within(dialog).getByLabelText("Rola")).toHaveValue("driver")
    expect(mock.patches).toHaveLength(0)

    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))
    const confirmAgain = await screen.findByRole("dialog", {
      name: "Wyłączyć konto?",
    })
    await user.click(
      within(confirmAgain).getByRole("button", { name: "Wyłącz konto" }),
    )

    expect(await screen.findByText("Użytkownik zaktualizowany")).toBeInTheDocument()
    expect(
      screen.getByText(`Konto ${testUser.email} zostało wyłączone.`),
    ).toBeInTheDocument()
    expect(mock.patches).toEqual([
      { url: String(testUser.id), body: { status: "disabled" } },
    ])
    await waitFor(() => {
      expect(rowFor(testUser.email)).toHaveTextContent("Wyłączony")
    })
  })

  it("sends role and status together in one PATCH after confirming disable", async () => {
    const user = userEvent.setup()
    const mock = mockStatefulUsers([testAdminUser, testUser])
    renderPage()
    await screen.findByText(testUser.email)

    await user.click(
      screen.getByRole("button", {
        name: `Edytuj użytkownika ${testUser.email}`,
      }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Edytuj użytkownika",
    })
    await user.selectOptions(within(dialog).getByLabelText("Rola"), "mechanic")
    await user.selectOptions(
      within(dialog).getByLabelText("Status"),
      "disabled",
    )
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    const confirm = await screen.findByRole("dialog", {
      name: "Wyłączyć konto?",
    })
    expect(confirm).toHaveTextContent("Rola: Kierowca → Mechanik")
    expect(confirm).toHaveTextContent("Status: Aktywny → Wyłączony")
    await user.click(
      within(confirm).getByRole("button", { name: "Wyłącz konto" }),
    )

    await waitFor(() => {
      expect(mock.patches).toEqual([
        {
          url: String(testUser.id),
          body: { role: "mechanic", status: "disabled" },
        },
      ])
    })
    await waitFor(() => {
      expect(rowFor(testUser.email)).toHaveTextContent("Mechanik")
      expect(rowFor(testUser.email)).toHaveTextContent("Wyłączony")
    })
  })

  it("re-enables a disabled user without confirmation and labels the action", async () => {
    const user = userEvent.setup()
    const disabledUser: User = {
      ...testMechanicUser,
      id: 19,
      email: "disabled@example.com",
      status: "disabled",
    }
    const mock = mockStatefulUsers([testAdminUser, disabledUser])
    renderPage()
    await screen.findByText(disabledUser.email)

    await user.click(
      screen.getByRole("button", {
        name: `Edytuj użytkownika ${disabledUser.email}`,
      }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Edytuj użytkownika",
    })
    await user.selectOptions(within(dialog).getByLabelText("Status"), "active")
    expect(
      within(dialog).getByRole("button", { name: "Włącz konto" }),
    ).toBeEnabled()

    await user.click(
      within(dialog).getByRole("button", { name: "Włącz konto" }),
    )

    expect(await screen.findByText("Użytkownik zaktualizowany")).toBeInTheDocument()
    expect(
      screen.getByText(`Konto ${disabledUser.email} zostało włączone.`),
    ).toBeInTheDocument()
    expect(mock.patches).toEqual([
      { url: String(disabledUser.id), body: { status: "active" } },
    ])
    await waitFor(() => {
      expect(rowFor(disabledUser.email)).toHaveTextContent("Aktywny")
    })
  })

  it("shows the last-admin conflict, returns to the form and preserves input", async () => {
    const user = userEvent.setup()
    mockStatefulUsers([testAdminUser, testUser])
    server.use(
      http.patch(apiUrl(`/users/${testUser.id}`), () =>
        problemResponse(409, "Conflict"),
      ),
    )
    renderPage()
    await screen.findByText(testUser.email)

    await user.click(
      screen.getByRole("button", {
        name: `Edytuj użytkownika ${testUser.email}`,
      }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Edytuj użytkownika",
    })
    await user.selectOptions(
      within(dialog).getByLabelText("Status"),
      "disabled",
    )
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))
    const confirm = await screen.findByRole("dialog", {
      name: "Wyłączyć konto?",
    })
    await user.click(
      within(confirm).getByRole("button", { name: "Wyłącz konto" }),
    )

    expect(
      await screen.findByRole("dialog", { name: "Edytuj użytkownika" }),
    ).toBeInTheDocument()
    expect(
      await screen.findByText(LAST_ADMIN_ERROR),
    ).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Nie udało się zapisać zmian",
    )
    expect(screen.getByLabelText("Status")).toHaveValue("disabled")
    expect(screen.getByLabelText("Rola")).toHaveValue("driver")
  })

  it("maps a defensive own-account 422 to the changed field", async () => {
    const user = userEvent.setup()
    mockStatefulUsers([testAdminUser, testUser])
    server.use(
      http.patch(apiUrl(`/users/${testUser.id}`), () =>
        validationResponse([
          {
            field: "role",
            code: "own_account",
            message: "You cannot change your own role or status.",
          },
        ]),
      ),
    )
    renderPage()
    await screen.findByText(testUser.email)

    await user.click(
      screen.getByRole("button", {
        name: `Edytuj użytkownika ${testUser.email}`,
      }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Edytuj użytkownika",
    })
    await user.selectOptions(within(dialog).getByLabelText("Rola"), "mechanic")
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(await within(dialog).findByText(OWN_ACCOUNT_ERROR)).toBeInTheDocument()
    expect(within(dialog).getByLabelText("Rola")).toHaveValue("mechanic")
    expect(within(dialog).getByLabelText("Rola")).toHaveAttribute(
      "aria-invalid",
      "true",
    )
  })

  it("shows a not-found error, keeps the dialog open and refreshes the list", async () => {
    const user = userEvent.setup()
    const mock = mockStatefulUsers([testAdminUser, testUser])
    server.use(
      http.patch(apiUrl(`/users/${testUser.id}`), () =>
        problemResponse(404, "Not Found"),
      ),
    )
    renderPage()
    await screen.findByText(testUser.email)
    const initialListCalls = mock.getListCalls()

    await user.click(
      screen.getByRole("button", {
        name: `Edytuj użytkownika ${testUser.email}`,
      }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Edytuj użytkownika",
    })
    await user.selectOptions(within(dialog).getByLabelText("Rola"), "mechanic")
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(await within(dialog).findByText(USER_NOT_FOUND_ERROR)).toBeInTheDocument()
    expect(screen.getByRole("dialog", { name: "Edytuj użytkownika" })).toBeInTheDocument()
    await waitFor(() => {
      expect(mock.getListCalls()).toBeGreaterThan(initialListCalls)
    })
  })
})
