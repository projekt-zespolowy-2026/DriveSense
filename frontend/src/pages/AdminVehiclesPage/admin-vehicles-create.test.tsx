import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type { Vehicle, VehicleList } from "@/api/generated/model"
import {
  problemResponse,
  TEST_API_BASE_URL,
  testVehicle,
  validationResponse,
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import { AdminVehiclesPage } from "./admin-vehicles-page"
import { DUPLICATE_VIN_ERROR } from "./vehicle-errors"
import {
  MAKE_REQUIRED_ERROR,
  MODEL_REQUIRED_ERROR,
  VIN_INVALID_ERROR,
  VIN_REQUIRED_ERROR,
  YEAR_INTEGER_ERROR,
  YEAR_RANGE_ERROR,
  YEAR_REQUIRED_ERROR,
} from "./vehicle-schema"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

function makeVehicle(id: number): Vehicle {
  return {
    ...testVehicle,
    id,
    vin: `WAUZZZ8V0JA${String(id).padStart(6, "0")}`,
  }
}

function renderPage() {
  return renderWithRouter(
    [{ path: "/admin/vehicles", element: <AdminVehiclesPage /> }],
    { initialEntries: ["/admin/vehicles"] },
  )
}

async function openCreateDialog() {
  await userEvent.click(
    await screen.findByRole("button", { name: "Dodaj pojazd" }),
  )
  return screen.findByRole("dialog", { name: "Dodaj pojazd" })
}

describe("AdminVehiclesPage create", () => {
  it("validates fields client-side, uppercases VIN and resets on cancel", async () => {
    const user = userEvent.setup()
    let postCalls = 0
    server.use(
      http.get(apiUrl("/vehicles"), () =>
        HttpResponse.json({
          items: [testVehicle],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies VehicleList),
      ),
      http.post(apiUrl("/vehicles"), () => {
        postCalls += 1
        return problemResponse(500)
      }),
    )
    renderPage()
    await screen.findByText(testVehicle.vin)

    let dialog = await openCreateDialog()
    await user.click(
      within(dialog).getByRole("button", { name: "Dodaj pojazd" }),
    )
    expect(within(dialog).getByText(VIN_REQUIRED_ERROR)).toBeInTheDocument()
    expect(within(dialog).getByText(MAKE_REQUIRED_ERROR)).toBeInTheDocument()
    expect(within(dialog).getByText(MODEL_REQUIRED_ERROR)).toBeInTheDocument()
    expect(within(dialog).getByText(YEAR_REQUIRED_ERROR)).toBeInTheDocument()
    expect(postCalls).toBe(0)

    await user.type(within(dialog).getByLabelText("VIN"), "abc")
    expect(within(dialog).getByLabelText("VIN")).toHaveValue("ABC")
    await user.type(within(dialog).getByLabelText("Marka"), "Skoda")
    await user.type(within(dialog).getByLabelText("Model"), "Octavia")
    await user.type(within(dialog).getByLabelText("Rok produkcji"), "1800")
    await user.click(
      within(dialog).getByRole("button", { name: "Dodaj pojazd" }),
    )
    expect(within(dialog).getByText(VIN_INVALID_ERROR)).toBeInTheDocument()
    expect(within(dialog).getByText(YEAR_RANGE_ERROR)).toBeInTheDocument()
    expect(postCalls).toBe(0)

    await user.clear(within(dialog).getByLabelText("Rok produkcji"))
    await user.type(within(dialog).getByLabelText("Rok produkcji"), "20x1")
    await user.click(
      within(dialog).getByRole("button", { name: "Dodaj pojazd" }),
    )
    expect(within(dialog).getByText(YEAR_INTEGER_ERROR)).toBeInTheDocument()

    await user.click(within(dialog).getByRole("button", { name: "Anuluj" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })

    dialog = await openCreateDialog()
    expect(within(dialog).getByLabelText("VIN")).toHaveValue("")
    expect(within(dialog).getByLabelText("Marka")).toHaveValue("")
    expect(within(dialog).getByLabelText("Model")).toHaveValue("")
    expect(within(dialog).getByLabelText("Rok produkcji")).toHaveValue("")
  })

  it("submits normalized data, shows a toast and refreshes the list", async () => {
    const user = userEvent.setup()
    const vehicles = [testVehicle]
    let receivedBody: unknown
    server.use(
      http.get(apiUrl("/vehicles"), () =>
        HttpResponse.json({
          items: vehicles,
          total: vehicles.length,
          limit: 20,
          offset: 0,
        } satisfies VehicleList),
      ),
      http.post(apiUrl("/vehicles"), async ({ request }) => {
        receivedBody = await request.json()
        const created: Vehicle = {
          id: 8,
          vin: "WAUZZZ8V0JA654321",
          make: "Ford",
          model: "Focus",
          year: 2018,
          owner_id: null,
          status: "active",
        }
        vehicles.push(created)
        return HttpResponse.json(created, { status: 201 })
      }),
    )
    renderPage()
    await screen.findByText(testVehicle.vin)

    const dialog = await openCreateDialog()
    await user.type(
      within(dialog).getByLabelText("VIN"),
      " wauzzz8v0ja654321 ",
    )
    await user.type(within(dialog).getByLabelText("Marka"), " Ford ")
    await user.type(within(dialog).getByLabelText("Model"), " Focus ")
    await user.type(within(dialog).getByLabelText("Rok produkcji"), "2018")
    await user.click(
      within(dialog).getByRole("button", { name: "Dodaj pojazd" }),
    )

    expect(await screen.findByText("Pojazd dodany")).toBeInTheDocument()
    expect(
      screen.getByText(
        "Pojazd Ford Focus (WAUZZZ8V0JA654321) został dodany.",
      ),
    ).toBeInTheDocument()
    expect(receivedBody).toEqual({
      vin: "WAUZZZ8V0JA654321",
      make: "Ford",
      model: "Focus",
      year: 2018,
    })
    expect(await screen.findByText("WAUZZZ8V0JA654321")).toBeInTheDocument()
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Dodaj pojazd" }),
      ).not.toBeInTheDocument()
    })
  })

  it("moves to the page containing the new vehicle after creation", async () => {
    const user = userEvent.setup()
    const vehicles = Array.from({ length: 20 }, (_, index) =>
      makeVehicle(index + 1),
    )
    const offsets: number[] = []
    server.use(
      http.get(apiUrl("/vehicles"), ({ request }) => {
        const url = new URL(request.url)
        const limit = Number(url.searchParams.get("limit") ?? 20)
        const offset = Number(url.searchParams.get("offset") ?? 0)
        offsets.push(offset)
        return HttpResponse.json({
          items: vehicles.slice(offset, offset + limit),
          total: vehicles.length,
          limit,
          offset,
        } satisfies VehicleList)
      }),
      http.post(apiUrl("/vehicles"), () => {
        const created = makeVehicle(21)
        vehicles.push(created)
        return HttpResponse.json(created, { status: 201 })
      }),
    )
    const { router } = renderPage()
    await screen.findByText("Wyświetlane 1–20 z 20")

    const dialog = await openCreateDialog()
    await user.type(
      within(dialog).getByLabelText("VIN"),
      makeVehicle(21).vin,
    )
    await user.type(within(dialog).getByLabelText("Marka"), "Skoda")
    await user.type(within(dialog).getByLabelText("Model"), "Octavia")
    await user.type(within(dialog).getByLabelText("Rok produkcji"), "2021")
    await user.click(
      within(dialog).getByRole("button", { name: "Dodaj pojazd" }),
    )

    expect(await screen.findByText("Strona 2 z 2")).toBeInTheDocument()
    expect(router.state.location.search).toBe("?page=2")
    await waitFor(() => {
      expect(offsets).toContain(20)
    })
  })

  it("maps backend 422 validation errors to VIN and year fields", async () => {
    const user = userEvent.setup()
    server.use(
      http.get(apiUrl("/vehicles"), () =>
        HttpResponse.json({
          items: [testVehicle],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies VehicleList),
      ),
      http.post(apiUrl("/vehicles"), () =>
        validationResponse([
          {
            field: "vin",
            code: "string_pattern_mismatch",
            message: "String should match pattern",
          },
          {
            field: "year",
            code: "less_than_equal",
            message: "Input should be less than or equal to 9999",
          },
        ]),
      ),
    )
    renderPage()
    await screen.findByText(testVehicle.vin)

    const dialog = await openCreateDialog()
    await user.type(
      within(dialog).getByLabelText("VIN"),
      "WAUZZZ8V0JA123456",
    )
    await user.type(within(dialog).getByLabelText("Marka"), "Skoda")
    await user.type(within(dialog).getByLabelText("Model"), "Octavia")
    await user.type(within(dialog).getByLabelText("Rok produkcji"), "2021")
    await user.click(
      within(dialog).getByRole("button", { name: "Dodaj pojazd" }),
    )

    expect(await within(dialog).findByText(VIN_INVALID_ERROR)).toBeInTheDocument()
    expect(within(dialog).getByText(YEAR_RANGE_ERROR)).toBeInTheDocument()
    expect(screen.getByRole("dialog", { name: "Dodaj pojazd" })).toBeInTheDocument()
  })

  it("maps a duplicate VIN conflict to the VIN field", async () => {
    const user = userEvent.setup()
    server.use(
      http.get(apiUrl("/vehicles"), () =>
        HttpResponse.json({
          items: [testVehicle],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies VehicleList),
      ),
      http.post(apiUrl("/vehicles"), () => problemResponse(409)),
    )
    renderPage()
    await screen.findByText(testVehicle.vin)

    const dialog = await openCreateDialog()
    await user.type(
      within(dialog).getByLabelText("VIN"),
      "WAUZZZ8V0JA123456",
    )
    await user.type(within(dialog).getByLabelText("Marka"), "Skoda")
    await user.type(within(dialog).getByLabelText("Model"), "Octavia")
    await user.type(within(dialog).getByLabelText("Rok produkcji"), "2021")
    await user.click(
      within(dialog).getByRole("button", { name: "Dodaj pojazd" }),
    )

    expect(await within(dialog).findByText(DUPLICATE_VIN_ERROR)).toBeInTheDocument()
  })
})
