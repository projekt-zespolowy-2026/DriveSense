import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type { DtcCode, DtcCodeList, DtcSeverity } from "@/api/generated/model"
import { DTC_CATALOG_PAGE_SIZE } from "@/lib/dtc-format"
import { TEST_API_BASE_URL, problemResponse } from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import { DtcCatalogPage } from "./dtc-catalog-page"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

const testRoutes = [{ path: "/mechanic/dtc", element: <DtcCatalogPage /> }]

function buildEntry(
  code: string,
  severity: DtcSeverity = "moderate",
  description = `Opis kodu ${code}`,
): DtcCode {
  return {
    code,
    description_pl: description,
    severity,
    driver_advice: "Wskazówka dla kierowcy.",
    mechanic_advice: "Wskazówka dla mechanika.",
  }
}

function buildList(
  items: DtcCode[],
  options: { total?: number; limit?: number; offset?: number } = {},
): DtcCodeList {
  return {
    items,
    total: options.total ?? items.length,
    limit: options.limit ?? DTC_CATALOG_PAGE_SIZE,
    offset: options.offset ?? 0,
  }
}

describe("DtcCatalogPage", () => {
  it("renders the catalog table, severity badges and detail links", async () => {
    const requests: URL[] = []
    server.use(
      http.get(apiUrl("/dtc"), ({ request }) => {
        requests.push(new URL(request.url))
        return HttpResponse.json(
          buildList(
            [
              buildEntry("P0115", "moderate", "Usterka czujnika temperatury"),
              buildEntry("P0128", "info", "Termostat otwarty"),
            ],
            { total: 2 },
          ),
        )
      }),
    )

    renderWithRouter(testRoutes, { initialEntries: ["/mechanic/dtc"] })

    expect(
      await screen.findByRole("heading", { name: "Katalog DTC" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("P0115")).toBeInTheDocument()
    const table = screen.getByRole("table")
    expect(within(table).getByText("Usterka czujnika temperatury")).toBeInTheDocument()
    expect(within(table).getByText("Umiarkowany")).toBeInTheDocument()
    expect(within(table).getByText("Informacyjny")).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Szczegóły kodu P0115" }),
    ).toHaveAttribute("href", "/mechanic/dtc/P0115")
    expect(
      screen.getByRole("link", { name: "Szczegóły kodu P0128" }),
    ).toHaveAttribute("href", "/mechanic/dtc/P0128")
    expect(screen.getByText("Wyświetlane 1–2 z 2")).toBeInTheDocument()
    expect(screen.getByText("Strona 1 z 1")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Poprzednia" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Następna" })).toBeDisabled()

    expect(requests[0]?.searchParams.get("limit")).toBe(
      String(DTC_CATALOG_PAGE_SIZE),
    )
    expect(requests[0]?.searchParams.get("offset")).toBe("0")
    expect(requests[0]?.searchParams.get("severity")).toBeNull()
  })

  it("syncs the severity filter and pagination with the URL and API query", async () => {
    const user = userEvent.setup()
    const requests: URL[] = []
    server.use(
      http.get(apiUrl("/dtc"), ({ request }) => {
        const url = new URL(request.url)
        requests.push(url)
        const severity = url.searchParams.get("severity")
        const offset = Number(url.searchParams.get("offset") ?? "0")
        const total = 8
        const remaining = Math.max(0, total - offset)
        const count = Math.min(DTC_CATALOG_PAGE_SIZE, remaining)
        const items = Array.from({ length: count }, (_, index) =>
          buildEntry(
            `P${String(1100 + offset + index)}`,
            severity === "moderate" ? "moderate" : "critical",
          ),
        )
        return HttpResponse.json(buildList(items, { total, offset }))
      }),
    )

    const { router } = renderWithRouter(testRoutes, {
      initialEntries: ["/mechanic/dtc?severity=critical&page=2"],
    })

    expect(await screen.findByText("P1105")).toBeInTheDocument()
    expect(screen.getByText("Wyświetlane 6–8 z 8")).toBeInTheDocument()
    expect(requests[0]?.searchParams.get("severity")).toBe("critical")
    expect(requests[0]?.searchParams.get("offset")).toBe("5")

    await user.selectOptions(
      screen.getByLabelText("Poziom ważności"),
      "moderate",
    )

    await waitFor(() => {
      expect(requests).toHaveLength(2)
    })
    expect(requests[1]?.searchParams.get("severity")).toBe("moderate")
    expect(requests[1]?.searchParams.get("offset")).toBe("0")
    expect(router.state.location.search).toBe("?severity=moderate")
    expect(await screen.findByText("P1100")).toBeInTheDocument()
    expect(screen.getByText("Wyświetlane 1–5 z 8")).toBeInTheDocument()
    expect(screen.getByText("Strona 1 z 2")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Następna" }))

    await waitFor(() => {
      expect(requests).toHaveLength(3)
    })
    expect(requests[2]?.searchParams.get("severity")).toBe("moderate")
    expect(requests[2]?.searchParams.get("offset")).toBe("5")
    expect(router.state.location.search).toBe("?severity=moderate&page=2")
    expect(await screen.findByText("P1105")).toBeInTheDocument()
    expect(screen.getByText("Strona 2 z 2")).toBeInTheDocument()
  })

  it("shows an out-of-range page state and returns to the first page", async () => {
    const user = userEvent.setup()
    const requests: URL[] = []
    server.use(
      http.get(apiUrl("/dtc"), ({ request }) => {
        const url = new URL(request.url)
        requests.push(url)
        const offset = Number(url.searchParams.get("offset") ?? "0")
        if (offset >= 7) {
          return HttpResponse.json(buildList([], { total: 7, offset }))
        }
        return HttpResponse.json(
          buildList([buildEntry("P0115")], { total: 7, offset }),
        )
      }),
    )

    const { router } = renderWithRouter(testRoutes, {
      initialEntries: ["/mechanic/dtc?page=3"],
    })

    expect(
      await screen.findByText("Brak kodów na tej stronie"),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Strona 3 wykracza poza dostępny zakres/),
    ).toHaveTextContent("dostępne strony: 1–2")

    await user.click(
      screen.getByRole("button", { name: "Przejdź do pierwszej strony" }),
    )

    await waitFor(() => {
      expect(router.state.location.search).toBe("")
    })
    expect(await screen.findByText("P0115")).toBeInTheDocument()
    expect(requests.at(-1)?.searchParams.get("offset")).toBe("0")
  })

  it("shows a filtered empty state and clears both filter and page", async () => {
    const user = userEvent.setup()
    const requests: URL[] = []
    server.use(
      http.get(apiUrl("/dtc"), ({ request }) => {
        const url = new URL(request.url)
        requests.push(url)
        const severity = url.searchParams.get("severity")
        if (severity) {
          return HttpResponse.json(buildList([], { total: 0, offset: 0 }))
        }
        return HttpResponse.json(buildList([buildEntry("P0115")]))
      }),
    )

    const { router } = renderWithRouter(testRoutes, {
      initialEntries: ["/mechanic/dtc?severity=info&page=2"],
    })

    expect(
      await screen.findByText("Brak kodów o wybranej wadze"),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Wyczyść filtr" }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Wyczyść filtr" }))

    await waitFor(() => {
      expect(router.state.location.search).toBe("")
    })
    expect(await screen.findByText("P0115")).toBeInTheDocument()
    expect(requests.at(-1)?.searchParams.get("severity")).toBeNull()
    expect(requests.at(-1)?.searchParams.get("offset")).toBe("0")
  })

  it("shows a retryable error and recovers on retry", async () => {
    const user = userEvent.setup()
    let calls = 0
    server.use(
      http.get(apiUrl("/dtc"), () => {
        calls += 1
        if (calls === 1) {
          return problemResponse(500)
        }
        return HttpResponse.json(buildList([buildEntry("P0115")]))
      }),
    )

    renderWithRouter(testRoutes, { initialEntries: ["/mechanic/dtc"] })

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Nie udało się wczytać katalogu DTC")

    await user.click(screen.getByRole("button", { name: "Spróbuj ponownie" }))

    expect(await screen.findByText("P0115")).toBeVisible()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(calls).toBe(2)
  })

  it("shows a loading skeleton while the catalog is pending", async () => {
    let resolveDtc!: (response: Response) => void
    const pendingDtc = new Promise<Response>((resolve) => {
      resolveDtc = resolve
    })
    server.use(http.get(apiUrl("/dtc"), () => pendingDtc))

    renderWithRouter(testRoutes, { initialEntries: ["/mechanic/dtc"] })

    expect(screen.getByRole("status")).toHaveTextContent(
      "Wczytywanie katalogu DTC…",
    )

    await act(async () => {
      resolveDtc(HttpResponse.json(buildList([buildEntry("P0115")])))
    })

    expect(await screen.findByText("P0115")).toBeVisible()
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
  })
})
