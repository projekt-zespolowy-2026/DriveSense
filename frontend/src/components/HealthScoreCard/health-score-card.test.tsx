import { act, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type { HealthReport } from "@/api/generated/model"
import { formatDateTime } from "@/lib/trip-format"
import { TEST_API_BASE_URL, problemResponse } from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithProviders } from "@/test/render"

import { HealthScoreCard } from "./health-score-card"

const TRIP_ID = 11
const HEALTH_URL = `${TEST_API_BASE_URL}/trips/${TRIP_ID}/health`

function makeReport(overrides: Partial<HealthReport> = {}): HealthReport {
  return {
    id: 1,
    trip_id: TRIP_ID,
    score: 92,
    penalties: [],
    anomalies: [],
    model_version: "health-rules-v1",
    created_at: "2026-12-01T10:30:00Z",
    ...overrides,
  }
}

function mockHealthHandler(
  handler: () => Response | Promise<Response>,
): void {
  server.use(http.get(HEALTH_URL, handler))
}

function mockHealthReport(overrides: Partial<HealthReport> = {}): void {
  mockHealthHandler(() => HttpResponse.json(makeReport(overrides)))
}

describe("HealthScoreCard", () => {
  it.each([
    [80, "good", "Dobry", "bg-emerald-50"],
    [79, "warning", "Wymaga uwagi", "bg-amber-50"],
    [50, "warning", "Wymaga uwagi", "bg-amber-50"],
    [49, "critical", "Krytyczny", "bg-red-50"],
    [100, "good", "Dobry", "bg-emerald-50"],
    [0, "critical", "Krytyczny", "bg-red-50"],
  ] as const)(
    "renders score %i with the %s band, label and styling",
    async (score, band, label, backgroundColorClass) => {
      mockHealthReport({ score })

      renderWithProviders(<HealthScoreCard tripId={TRIP_ID} />)

      expect(await screen.findByText(`${score}/100`)).toBeVisible()

      const scorePanel = screen.getByTestId("health-score")
      expect(scorePanel).toHaveAttribute("data-band", band)
      expect(scorePanel).toHaveClass(backgroundColorClass)
      expect(within(scorePanel).getByText(label)).toBeVisible()
    },
  )

  it("renders penalties with descriptions and deducted points, plus metadata", async () => {
    const report = makeReport({
      score: 65,
      penalties: [
        {
          rule: "dtc_critical",
          points: 20,
          description: "Aktywny krytyczny kod DTC",
        },
        {
          rule: "hard_braking",
          points: 15,
          description: "Gwałtowne hamowanie",
        },
      ],
      anomalies: [{ sample_index: 4, score: 0.12 }],
      model_version: "health-rules-2026.12",
      created_at: "2026-12-01T10:30:00Z",
    })
    mockHealthHandler(() => HttpResponse.json(report))

    renderWithProviders(<HealthScoreCard tripId={TRIP_ID} />)

    expect(await screen.findByText("65/100")).toBeVisible()
    expect(screen.getByText("Aktywny krytyczny kod DTC")).toBeVisible()
    expect(screen.getByText("Gwałtowne hamowanie")).toBeVisible()
    expect(screen.getByText("-20 pkt")).toBeVisible()
    expect(screen.getByText("-15 pkt")).toBeVisible()
    expect(screen.getByText("dtc_critical")).toBeVisible()
    expect(screen.getByText("hard_braking")).toBeVisible()
    expect(screen.getByText("health-rules-2026.12")).toBeVisible()
    expect(screen.getByText(formatDateTime(report.created_at))).toBeVisible()
    expect(screen.queryByText(/anomal/i)).not.toBeInTheDocument()
    expect(screen.queryByText("0.12")).not.toBeInTheDocument()
  })

  it("shows the empty penalties state", async () => {
    mockHealthReport({ score: 100, penalties: [] })

    renderWithProviders(<HealthScoreCard tripId={TRIP_ID} />)

    expect(await screen.findByText("100/100")).toBeVisible()
    expect(screen.getByText("Brak naliczonych kar")).toBeVisible()
    expect(screen.queryByRole("list")).not.toBeInTheDocument()
  })

  it("renders a calm unavailable state for 404 without alert or retry", async () => {
    mockHealthHandler(() => problemResponse(404))

    renderWithProviders(<HealthScoreCard tripId={TRIP_ID} />)

    expect(
      await screen.findByRole("heading", { name: /Analiza niedostępna/i }),
    ).toBeVisible()
    expect(
      screen.getByText(/raport zdrowia tej trasy nie jest jeszcze dostępny/i),
    ).toBeVisible()
    expect(screen.getByText("Health Score")).toBeVisible()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Spróbuj ponownie" }),
    ).not.toBeInTheDocument()
    expect(screen.queryByTestId("health-score")).not.toBeInTheDocument()
  })

  it("shows a destructive alert for non-404 errors and recovers after retrying", async () => {
    const user = userEvent.setup()
    let calls = 0
    let resolveRetry!: (response: Response) => void
    const pendingRetry = new Promise<Response>((resolve) => {
      resolveRetry = resolve
    })

    mockHealthHandler(() => {
      calls += 1
      return calls === 1 ? problemResponse(500) : pendingRetry
    })

    renderWithProviders(<HealthScoreCard tripId={TRIP_ID} />)

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Nie udało się wczytać Health Score")

    await user.click(
      screen.getByRole("button", { name: "Spróbuj ponownie" }),
    )

    expect(calls).toBe(2)
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Wczytywanie oceny zdrowia trasy…",
    )
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()

    await act(async () => {
      resolveRetry(HttpResponse.json(makeReport({ score: 88 })))
    })

    expect(await screen.findByText("88/100")).toBeVisible()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(calls).toBe(2)
  })

  it("shows a loading skeleton with status text while pending", async () => {
    let resolveHealth!: (response: Response) => void
    const pendingHealth = new Promise<Response>((resolve) => {
      resolveHealth = resolve
    })
    mockHealthHandler(() => pendingHealth)

    renderWithProviders(<HealthScoreCard tripId={TRIP_ID} />)

    expect(screen.getByRole("status")).toHaveTextContent(
      "Wczytywanie oceny zdrowia trasy…",
    )
    expect(screen.getByText("Health Score")).toBeVisible()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()

    await act(async () => {
      resolveHealth(HttpResponse.json(makeReport({ score: 92 })))
    })

    expect(await screen.findByText("92/100")).toBeVisible()
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
  })
})
