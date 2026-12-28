import { act, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type { DtcCode } from "@/api/generated/model"
import { TEST_API_BASE_URL, problemResponse } from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithRouter } from "@/test/render"

import { DtcDetailsPage } from "./dtc-details-page"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

const testRoutes = [
  { path: "/driver/dtc/:code", element: <DtcDetailsPage role="driver" /> },
  { path: "/mechanic/dtc/:code", element: <DtcDetailsPage role="mechanic" /> },
]

const moderateEntry: DtcCode = {
  code: "P0115",
  description_pl:
    "Usterka obwodu czujnika temperatury cieczy chłodzącej silnika",
  severity: "moderate",
  driver_advice:
    "Możesz ostrożnie dojechać do serwisu, ale wskaźnik temperatury może pokazywać błędne wartości.",
}

describe("DtcDetailsPage", () => {
  it("renders code details, driver advice and a back link to the driver panel", async () => {
    server.use(
      http.get(apiUrl("/dtc/P0115"), () => HttpResponse.json(moderateEntry)),
    )

    renderWithRouter(testRoutes, {
      initialEntries: ["/driver/dtc/P0115"],
    })

    expect(
      await screen.findByRole("heading", { name: "Kod DTC" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("P0115")).toBeInTheDocument()
    expect(screen.getByText("Umiarkowany")).toBeInTheDocument()
    expect(screen.getByText(moderateEntry.description_pl)).toBeInTheDocument()
    expect(screen.getByText(moderateEntry.driver_advice)).toBeInTheDocument()
    expect(
      screen.getByRole("heading", { name: "Wskazówka dla kierowcy" }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Wskazówka dla mechanika" }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Wróć do panelu kierowcy" }),
    ).toHaveAttribute("href", "/driver")
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("never renders mechanic advice for a driver even if the response includes it", async () => {
    server.use(
      http.get(apiUrl("/dtc/P0115"), () =>
        HttpResponse.json({
          ...moderateEntry,
          mechanic_advice: "Sprawdź czujnik ECT oraz wiązkę.",
        } satisfies DtcCode),
      ),
    )

    renderWithRouter(testRoutes, {
      initialEntries: ["/driver/dtc/P0115"],
    })

    expect(
      await screen.findByRole("heading", { name: "Wskazówka dla kierowcy" }),
    ).toBeInTheDocument()
    expect(screen.getByText(moderateEntry.driver_advice)).toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Wskazówka dla mechanika" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText("Sprawdź czujnik ECT oraz wiązkę."),
    ).not.toBeInTheDocument()
  })

  it("renders mechanic advice instead of driver advice when the response includes it", async () => {
    server.use(
      http.get(apiUrl("/dtc/P0115"), () =>
        HttpResponse.json({
          ...moderateEntry,
          mechanic_advice: "Sprawdź czujnik ECT oraz wiązkę.",
        } satisfies DtcCode),
      ),
    )

    renderWithRouter(testRoutes, {
      initialEntries: ["/mechanic/dtc/P0115"],
    })

    expect(
      await screen.findByRole("heading", { name: "Wskazówka dla mechanika" }),
    ).toBeInTheDocument()
    expect(
      screen.getByText("Sprawdź czujnik ECT oraz wiązkę."),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Wskazówka dla kierowcy" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText(moderateEntry.driver_advice),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Wróć do panelu mechanika" }),
    ).toHaveAttribute("href", "/mechanic")
  })

  it("falls back to driver advice for a mechanic when mechanic advice is absent", async () => {
    server.use(
      http.get(apiUrl("/dtc/P0115"), () => HttpResponse.json(moderateEntry)),
    )

    renderWithRouter(testRoutes, {
      initialEntries: ["/mechanic/dtc/P0115"],
    })

    expect(
      await screen.findByRole("heading", { name: "Wskazówka dla kierowcy" }),
    ).toBeInTheDocument()
    expect(screen.getByText(moderateEntry.driver_advice)).toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Wskazówka dla mechanika" }),
    ).not.toBeInTheDocument()
  })

  it("renders a not-found view for a 404 without an error alert", async () => {
    server.use(
      http.get(apiUrl("/dtc/P9999"), () => problemResponse(404)),
    )

    renderWithRouter(testRoutes, {
      initialEntries: ["/driver/dtc/P9999"],
    })

    expect(
      await screen.findByRole("heading", { name: "Nie znaleziono kodu DTC" }),
    ).toBeInTheDocument()
    expect(
      screen.getByText("Kod DTC o podanym oznaczeniu nie istnieje w katalogu."),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Wróć do panelu kierowcy" }),
    ).toHaveAttribute("href", "/driver")
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("shows a retryable alert for non-404 errors and recovers after retrying", async () => {
    const user = userEvent.setup()
    let calls = 0
    server.use(
      http.get(apiUrl("/dtc/P0115"), () => {
        calls += 1
        return calls === 1
          ? problemResponse(500)
          : HttpResponse.json(moderateEntry)
      }),
    )

    renderWithRouter(testRoutes, {
      initialEntries: ["/driver/dtc/P0115"],
    })

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Nie udało się wczytać kodu DTC")

    await user.click(
      screen.getByRole("button", { name: "Spróbuj ponownie" }),
    )

    expect(await screen.findByText(moderateEntry.driver_advice)).toBeVisible()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(calls).toBe(2)
  })

  it("shows a loading skeleton while the code is pending", async () => {
    let resolveDtc!: (response: Response) => void
    const pendingDtc = new Promise<Response>((resolve) => {
      resolveDtc = resolve
    })
    server.use(http.get(apiUrl("/dtc/P0115"), () => pendingDtc))

    renderWithRouter(testRoutes, {
      initialEntries: ["/driver/dtc/P0115"],
    })

    expect(screen.getByRole("status")).toHaveTextContent(
      "Wczytywanie opisu kodu DTC…",
    )

    await act(async () => {
      resolveDtc(HttpResponse.json(moderateEntry))
    })

    expect(await screen.findByText(moderateEntry.driver_advice)).toBeVisible()
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
  })
})
