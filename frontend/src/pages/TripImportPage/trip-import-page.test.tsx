import { fireEvent, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router"
import { describe, expect, it } from "vitest"

import { renderWithProviders } from "@/test/render"

import {
  MAX_IMPORT_FILE_SIZE_BYTES,
  IMPORT_EMPTY_FILE_ERROR,
  IMPORT_FORMAT_ERROR,
  IMPORT_TOO_LARGE_ERROR,
} from "@/lib/trip-import"

import { TripImportPage } from "./trip-import-page"

function renderPage(role: "mechanic" | "admin" = "mechanic") {
  return renderWithProviders(
    <MemoryRouter>
      <TripImportPage role={role} />
    </MemoryRouter>,
  )
}

function makeFile(
  name: string,
  content: BlobPart = "{}",
  type = "application/json",
) {
  return new File([content], name, { type })
}

describe("TripImportPage UI", () => {
  it("renders the importer header, back link and sample CSV link", () => {
    renderPage()

    expect(
      screen.getByRole("heading", { name: "Importer tras" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Wróć do panelu mechanika" }),
    ).toHaveAttribute("href", "/mechanic")
    expect(
      screen.getByRole("group", { name: "Strefa upuszczania pliku" }),
    ).toBeInTheDocument()

    const sampleLink = screen.getByRole("link", {
      name: "Pobierz przykładowy plik CSV",
    })
    expect(sampleLink).toHaveAttribute(
      "download",
      "trip_fault_p0115.example.csv",
    )
    expect(sampleLink.getAttribute("href")).toMatch(/^data:text\/csv/)
    expect(
      decodeURIComponent(sampleLink.getAttribute("href") ?? ""),
    ).toContain("device_id,vin,start_time,end_time,dtc_codes")
  })

  it("uses the admin back link for the admin role", () => {
    renderPage("admin")

    expect(
      screen.getByRole("link", { name: "Wróć do panelu administratora" }),
    ).toHaveAttribute("href", "/admin")
  })

  it("validates the selected file extension and shows a clear error", async () => {
    const user = userEvent.setup({ applyAccept: false })
    renderPage()
    const input = screen.getByLabelText("Plik z trasą (JSON lub CSV)")

    await user.upload(input, makeFile("trip.txt", "nope", "text/plain"))

    expect(screen.getByRole("alert")).toHaveTextContent(IMPORT_FORMAT_ERROR)
    expect(screen.queryByText("trip.txt")).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Usuń plik" }),
    ).not.toBeInTheDocument()
  })

  it("rejects empty files", async () => {
    const user = userEvent.setup()
    renderPage()
    const input = screen.getByLabelText("Plik z trasą (JSON lub CSV)")

    await user.upload(input, makeFile("empty.json", ""))

    expect(screen.getByRole("alert")).toHaveTextContent(IMPORT_EMPTY_FILE_ERROR)
  })

  it("rejects files over the size limit", async () => {
    const user = userEvent.setup()
    renderPage()
    const input = screen.getByLabelText("Plik z trasą (JSON lub CSV)")

    await user.upload(
      input,
      makeFile(
        "big.json",
        new Uint8Array(MAX_IMPORT_FILE_SIZE_BYTES + 1),
      ),
    )

    expect(screen.getByRole("alert")).toHaveTextContent(
      IMPORT_TOO_LARGE_ERROR,
    )
    expect(screen.queryByText("big.json")).not.toBeInTheDocument()
  })

  it("selects a valid file, shows its metadata and allows clearing it", async () => {
    const user = userEvent.setup()
    renderPage()
    const input = screen.getByLabelText("Plik z trasą (JSON lub CSV)")

    await user.upload(input, makeFile("TRIP.CSV", "a,b\n1,2", "text/csv"))

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(screen.getByText("TRIP.CSV")).toBeInTheDocument()
    expect(screen.getByText(/7 B/)).toHaveTextContent("CSV")

    await user.click(screen.getByRole("button", { name: "Usuń plik" }))

    expect(screen.queryByText("TRIP.CSV")).not.toBeInTheDocument()
  })

  it("accepts a file dropped onto the drop zone", () => {
    renderPage()
    const dropZone = screen.getByRole("group", {
      name: "Strefa upuszczania pliku",
    })

    fireEvent.drop(dropZone, {
      dataTransfer: { files: [makeFile("dropped.json", '{"a":1}')] },
    })

    expect(screen.getByText("dropped.json")).toBeInTheDocument()
    expect(screen.getByText(/7 B/)).toHaveTextContent("JSON")
  })

  it("keeps the submit button disabled until a valid file is selected", async () => {
    const user = userEvent.setup()
    renderPage()
    const submit = screen.getByRole("button", { name: "Importuj trasę" })
    expect(submit).toBeDisabled()

    await user.upload(
      screen.getByLabelText("Plik z trasą (JSON lub CSV)"),
      makeFile("trip.json", "{}"),
    )
    expect(submit).toBeEnabled()

    await user.click(screen.getByRole("button", { name: "Usuń plik" }))
    expect(submit).toBeDisabled()
  })

  it("replaces the error when a valid file is selected after an invalid one", async () => {
    const user = userEvent.setup({ applyAccept: false })
    renderPage()
    const input = screen.getByLabelText("Plik z trasą (JSON lub CSV)")

    await user.upload(input, makeFile("trip.txt", "nope", "text/plain"))
    expect(screen.getByRole("alert")).toBeInTheDocument()

    await user.upload(input, makeFile("trip.json", "{}"))

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(screen.getByText("trip.json")).toBeInTheDocument()
  })
})
