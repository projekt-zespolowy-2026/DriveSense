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
import { VEHICLE_NOT_FOUND_ERROR } from "./vehicle-errors"
import {
  INVALID_VEHICLE_STATUS_ERROR,
  MAKE_REQUIRED_ERROR,
  YEAR_RANGE_ERROR,
} from "./vehicle-schema"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

function renderPage() {
  return renderWithRouter(
    [{ path: "/admin/vehicles", element: <AdminVehiclesPage /> }],
    { initialEntries: ["/admin/vehicles"] },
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

async function openEditDialog(vin = testVehicle.vin) {
  await userEvent.click(
    await screen.findByRole("button", { name: `Edytuj pojazd ${vin}` }),
  )
  return screen.findByRole("dialog", { name: "Edytuj pojazd" })
}

describe("AdminVehiclesPage edit", () => {
  it("prefills the form, disables saving without changes and closes on cancel", async () => {
    server.use(
      http.get(apiUrl("/vehicles"), () =>
        HttpResponse.json({
          items: [
            {
              ...testVehicle,
              make: " ",
              model: "",
              owner_id: null,
              status: "inactive",
            },
          ],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies VehicleList),
      ),
    )
    renderPage()
    const dialog = await openEditDialog()

    expect(within(dialog).getByLabelText("VIN")).toHaveValue(testVehicle.vin)
    expect(within(dialog).getByLabelText("VIN")).toHaveAttribute("readonly")
    expect(
      within(dialog).getByText("VIN nie może być zmieniony."),
    ).toBeInTheDocument()
    expect(within(dialog).getByLabelText("Marka")).toHaveValue(" ")
    expect(within(dialog).getByLabelText("Model")).toHaveValue("")
    expect(within(dialog).getByLabelText("Rok produkcji")).toHaveValue("2021")
    expect(within(dialog).getByLabelText("Status")).toHaveValue("inactive")
    expect(within(dialog).getByRole("button", { name: "Zapisz" })).toBeDisabled()

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Anuluj" }),
    )
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Edytuj pojazd" }),
      ).not.toBeInTheDocument()
    })
  })

  it("sends only changed fields and refreshes the list after saving", async () => {
    const user = userEvent.setup()
    let receivedBody: unknown
    const vehicles = [{ ...testVehicle }]
    server.use(
      http.get(apiUrl("/vehicles"), () => vehiclesBody(vehicles)),
      http.patch(apiUrl(`/vehicles/${testVehicle.id}`), async ({ request }) => {
        receivedBody = await request.json()
        const updated: Vehicle = { ...testVehicle, year: 2022 }
        vehicles[0] = updated
        return HttpResponse.json(updated)
      }),
    )
    renderPage()
    const dialog = await openEditDialog()

    await user.clear(within(dialog).getByLabelText("Rok produkcji"))
    await user.type(within(dialog).getByLabelText("Rok produkcji"), "2022")
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(await screen.findByText("Pojazd zaktualizowany")).toBeInTheDocument()
    expect(
      screen.getByText(`Dane pojazdu ${testVehicle.vin} zostały zapisane.`),
    ).toBeInTheDocument()
    expect(receivedBody).toEqual({ year: 2022 })
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Edytuj pojazd" }),
      ).not.toBeInTheDocument()
    })
    const row = screen.getByText(testVehicle.vin).closest("tr")
    expect(row).toHaveTextContent("2022")
  })

  it("updates the vehicle status to inactive", async () => {
    const user = userEvent.setup()
    let receivedBody: unknown
    const vehicles = [{ ...testVehicle }]
    server.use(
      http.get(apiUrl("/vehicles"), () => vehiclesBody(vehicles)),
      http.patch(apiUrl(`/vehicles/${testVehicle.id}`), async ({ request }) => {
        receivedBody = await request.json()
        const updated: Vehicle = { ...testVehicle, status: "inactive" }
        vehicles[0] = updated
        return HttpResponse.json(updated)
      }),
    )
    renderPage()
    const dialog = await openEditDialog()

    await user.selectOptions(
      within(dialog).getByLabelText("Status"),
      "inactive",
    )
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(await screen.findByText("Pojazd zaktualizowany")).toBeInTheDocument()
    expect(receivedBody).toEqual({ status: "inactive" })
    const row = screen.getByText(testVehicle.vin).closest("tr")
    await waitFor(() => {
      expect(row).toHaveTextContent("Nieaktywny")
    })
  })

  it("validates details client-side before sending a request", async () => {
    const user = userEvent.setup()
    let patchCalls = 0
    server.use(
      http.get(apiUrl("/vehicles"), () =>
        HttpResponse.json({
          items: [testVehicle],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies VehicleList),
      ),
      http.patch(apiUrl(`/vehicles/${testVehicle.id}`), () => {
        patchCalls += 1
        return problemResponse(500)
      }),
    )
    renderPage()
    const dialog = await openEditDialog()

    await user.clear(within(dialog).getByLabelText("Marka"))
    await user.clear(within(dialog).getByLabelText("Rok produkcji"))
    await user.type(within(dialog).getByLabelText("Rok produkcji"), "1800")
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(within(dialog).getByText(MAKE_REQUIRED_ERROR)).toBeInTheDocument()
    expect(within(dialog).getByText(YEAR_RANGE_ERROR)).toBeInTheDocument()
    expect(patchCalls).toBe(0)
  })

  it("maps backend 422 validation errors and 404 responses", async () => {
    const user = userEvent.setup()
    let listCalls = 0
    server.use(
      http.get(apiUrl("/vehicles"), () => {
        listCalls += 1
        return HttpResponse.json({
          items: [testVehicle],
          total: 1,
          limit: 20,
          offset: 0,
        } satisfies VehicleList)
      }),
      http.patch(apiUrl(`/vehicles/${testVehicle.id}`), () =>
        validationResponse([
          {
            field: "year",
            code: "less_than_equal",
            message: "Input should be less than or equal to 9999",
          },
          {
            field: "status",
            code: "literal_error",
            message: "Input should be 'active' or 'inactive'",
          },
        ]),
      ),
    )
    renderPage()
    let dialog = await openEditDialog()

    await user.clear(within(dialog).getByLabelText("Rok produkcji"))
    await user.type(within(dialog).getByLabelText("Rok produkcji"), "2022")
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(await within(dialog).findByText(YEAR_RANGE_ERROR)).toBeInTheDocument()
    expect(
      within(dialog).getByText(INVALID_VEHICLE_STATUS_ERROR),
    ).toBeInTheDocument()

    await user.click(within(dialog).getByRole("button", { name: "Anuluj" }))
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })

    server.use(
      http.patch(apiUrl(`/vehicles/${testVehicle.id}`), () =>
        problemResponse(404),
      ),
    )
    dialog = await openEditDialog()
    await user.clear(within(dialog).getByLabelText("Rok produkcji"))
    await user.type(within(dialog).getByLabelText("Rok produkcji"), "2022")
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }))

    expect(
      await within(dialog).findByText(VEHICLE_NOT_FOUND_ERROR),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(listCalls).toBe(2)
    })
  })
})
