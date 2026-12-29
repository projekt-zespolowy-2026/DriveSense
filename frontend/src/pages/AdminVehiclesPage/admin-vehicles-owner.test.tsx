import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type {
  User,
  UserList,
  Vehicle,
  VehicleList,
} from "@/api/generated/model"
import {
  TEST_API_BASE_URL,
  testUser,
  testVehicle,
  validationResponse,
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import { AdminVehiclesPage } from "./admin-vehicles-page"
import { OWNER_NOT_FOUND_ERROR } from "./vehicle-errors"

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

const anna = makeUser(18, { email: "anna@example.com" })
const disabledDriver = makeUser(19, {
  email: "disabled@example.com",
  status: "disabled",
})
const mechanic = makeUser(20, {
  email: "mechanic@example.com",
  role: "mechanic",
})
const allUsers = [testUser, anna, disabledDriver, mechanic]

function renderPage() {
  return renderWithRouter(
    [{ path: "/admin/vehicles", element: <AdminVehiclesPage /> }],
    { initialEntries: ["/admin/vehicles"] },
  )
}

function mockUsers() {
  server.use(
    http.get(apiUrl("/users"), () =>
      HttpResponse.json({
        items: allUsers,
        total: allUsers.length,
        limit: 200,
        offset: 0,
      } satisfies UserList),
    ),
  )
}

function vehiclesBody(vehicles: Vehicle[]) {
  return HttpResponse.json({
    items: vehicles,
    total: vehicles.length,
    limit: 20,
    offset: 0,
  } satisfies VehicleList)
}

async function openEditDialog() {
  await userEvent.click(
    await screen.findByRole("button", {
      name: `Edytuj pojazd ${testVehicle.vin}`,
    }),
  )
  return screen.findByRole("dialog", { name: "Edytuj pojazd" })
}

describe("AdminVehiclesPage owner assignment", () => {
  it("offers only active drivers but keeps a current owner outside that set", async () => {
    mockUsers()
    const vehicles = [{ ...testVehicle, owner_id: disabledDriver.id }]
    server.use(http.get(apiUrl("/vehicles"), () => vehiclesBody(vehicles)))
    renderPage()
    const dialog = await openEditDialog()

    await waitFor(() => {
      expect(
        within(dialog).getByLabelText("Właściciel"),
      ).toHaveValue(String(disabledDriver.id))
    })
    const select = within(dialog).getByLabelText("Właściciel")
    const options = within(select)
      .getAllByRole("option")
      .map((option) => option.textContent)
    expect(options).toEqual([
      "Nieprzypisany",
      disabledDriver.email,
      testUser.email,
      anna.email,
    ])
  })

  it("assigns an owner during edit and refreshes the list", async () => {
    const user = userEvent.setup()
    mockUsers()
    let receivedBody: unknown
    const vehicles: Vehicle[] = [{ ...testVehicle, owner_id: null }]
    server.use(
      http.get(apiUrl("/vehicles"), () => vehiclesBody(vehicles)),
      http.patch(apiUrl(`/vehicles/${testVehicle.id}`), async ({ request }) => {
        receivedBody = await request.json()
        const updated: Vehicle = { ...testVehicle, owner_id: anna.id }
        vehicles[0] = updated
        return HttpResponse.json(updated)
      }),
    )
    renderPage()
    const dialog = await openEditDialog()

    await waitFor(() => {
      expect(
        within(dialog).getByRole("option", { name: anna.email }),
      ).toBeInTheDocument()
    })
    expect(within(dialog).getByLabelText("Właściciel")).toHaveValue("")
    await user.selectOptions(
      within(dialog).getByLabelText("Właściciel"),
      String(anna.id),
    )
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(await screen.findByText("Pojazd zaktualizowany")).toBeInTheDocument()
    expect(receivedBody).toEqual({ owner_id: anna.id })
    const row = screen.getByText(testVehicle.vin).closest("tr")
    await waitFor(() => {
      expect(row).toHaveTextContent(anna.email)
    })
  })

  it("clears the owner by sending null", async () => {
    const user = userEvent.setup()
    mockUsers()
    let receivedBody: unknown
    const vehicles = [{ ...testVehicle }]
    server.use(
      http.get(apiUrl("/vehicles"), () => vehiclesBody(vehicles)),
      http.patch(apiUrl(`/vehicles/${testVehicle.id}`), async ({ request }) => {
        receivedBody = await request.json()
        const updated: Vehicle = { ...testVehicle, owner_id: null }
        vehicles[0] = updated
        return HttpResponse.json(updated)
      }),
    )
    renderPage()
    const dialog = await openEditDialog()

    await waitFor(() => {
      expect(
        within(dialog).getByLabelText("Właściciel"),
      ).toHaveValue(String(testUser.id))
    })
    await user.selectOptions(
      within(dialog).getByLabelText("Właściciel"),
      "",
    )
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(await screen.findByText("Pojazd zaktualizowany")).toBeInTheDocument()
    expect(receivedBody).toEqual({ owner_id: null })
    const row = screen.getByText(testVehicle.vin).closest("tr")
    await waitFor(() => {
      expect(row).toHaveTextContent("Nieprzypisany")
    })
  })

  it("assigns an owner during creation", async () => {
    const user = userEvent.setup()
    mockUsers()
    let receivedBody: unknown
    const vehicles: Vehicle[] = []
    server.use(
      http.get(apiUrl("/vehicles"), () => vehiclesBody(vehicles)),
      http.post(apiUrl("/vehicles"), async ({ request }) => {
        receivedBody = await request.json()
        const created: Vehicle = {
          ...testVehicle,
          id: 8,
          vin: "WAUZZZ8V0JA123456",
          owner_id: anna.id,
        }
        vehicles.push(created)
        return HttpResponse.json(created, { status: 201 })
      }),
    )
    renderPage()
    await screen.findByText("Brak pojazdów")

    await user.click(screen.getByRole("button", { name: "Dodaj pojazd" }))
    const dialog = await screen.findByRole("dialog", {
      name: "Dodaj pojazd",
    })
    await waitFor(() => {
      expect(
        within(dialog).getByRole("option", { name: anna.email }),
      ).toBeInTheDocument()
    })
    await user.type(
      within(dialog).getByLabelText("VIN"),
      "WAUZZZ8V0JA123456",
    )
    await user.type(within(dialog).getByLabelText("Marka"), "Skoda")
    await user.type(within(dialog).getByLabelText("Model"), "Octavia")
    await user.type(within(dialog).getByLabelText("Rok produkcji"), "2021")
    await user.selectOptions(
      within(dialog).getByLabelText("Właściciel"),
      String(anna.id),
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Dodaj pojazd" }),
    )

    expect(await screen.findByText("Pojazd dodany")).toBeInTheDocument()
    expect(receivedBody).toEqual({
      vin: "WAUZZZ8V0JA123456",
      make: "Skoda",
      model: "Octavia",
      year: 2021,
      owner_id: anna.id,
    })
  })

  it("maps an unknown owner validation error to the owner field", async () => {
    const user = userEvent.setup()
    mockUsers()
    server.use(
      http.get(apiUrl("/vehicles"), () =>
        vehiclesBody([{ ...testVehicle, owner_id: null }]),
      ),
      http.patch(apiUrl(`/vehicles/${testVehicle.id}`), () =>
        validationResponse([
          {
            field: "owner_id",
            code: "unknown_user",
            message: "User does not exist.",
          },
        ]),
      ),
    )
    renderPage()
    const dialog = await openEditDialog()

    await waitFor(() => {
      expect(
        within(dialog).getByRole("option", { name: anna.email }),
      ).toBeInTheDocument()
    })
    await user.selectOptions(
      within(dialog).getByLabelText("Właściciel"),
      String(anna.id),
    )
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(
      await within(dialog).findByText(OWNER_NOT_FOUND_ERROR),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByLabelText("Właściciel"),
    ).toHaveAttribute("aria-invalid", "true")
  })
})
