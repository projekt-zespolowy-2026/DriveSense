import { act, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import type { ComponentProps } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type {
  TelemetryResponse,
  TelemetrySample,
} from "@/api/generated/model"
import { TELEMETRY_MAX_POINTS } from "@/lib/trip-format"
import { TEST_API_BASE_URL, problemResponse } from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"
import { renderWithProviders } from "@/test/render"

import { TelemetryCharts } from "./telemetry-charts"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

const captured = vi.hoisted(() => ({
  charts: [] as Array<{
    data: unknown
    title?: string
    role?: string
  }>,
  yAxes: [] as Array<{
    domain?: unknown
    allowDataOverflow?: unknown
  }>,
  xAxes: [] as Array<{
    dataKey?: unknown
    tickFormat?: (value: number) => string
  }>,
  tooltips: [] as Array<{
    labelFormat?: (label: number) => string
  }>,
}))

vi.mock("recharts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("recharts")>()
  const ActualLineChart = actual.LineChart
  const ActualYAxis = actual.YAxis
  const ActualXAxis = actual.XAxis
  const ActualTooltip = actual.Tooltip

  return {
    ...actual,
    LineChart: (props: ComponentProps<typeof actual.LineChart>) => {
      captured.charts.push({
        data: props.data,
        title: props.title,
        role: props.role,
      })
      return <ActualLineChart {...props} />
    },
    YAxis: (props: ComponentProps<typeof actual.YAxis>) => {
      captured.yAxes.push({
        domain: props.domain,
        allowDataOverflow: props.allowDataOverflow,
      })
      return <ActualYAxis {...props} />
    },
    XAxis: (props: ComponentProps<typeof actual.XAxis>) => {
      captured.xAxes.push({
        dataKey: props.dataKey,
        tickFormat: (value: number) =>
          String(props.tickFormatter?.(value, 0) ?? ""),
      })
      return <ActualXAxis {...props} />
    },
    Tooltip: (props: ComponentProps<typeof actual.Tooltip>) => {
      captured.tooltips.push({
        labelFormat: (label: number) =>
          String(props.labelFormatter?.(label, []) ?? ""),
      })
      return <ActualTooltip {...props} />
    },
  }
})

const spikeSamples: TelemetrySample[] = [
  { t: 0, rpm: 800, speed: 0, coolant_temp: 90, load: 10 },
  { t: 30, rpm: 2400, speed: 45, coolant_temp: -40, load: 60 },
  { t: 75, rpm: 3200, speed: 72, coolant_temp: 125, load: 85 },
]

type Endpoint = "telemetry"

interface TelemetryMockOptions {
  tripId?: number
  telemetry?: TelemetryResponse
  telemetryHandler?: (
    request: Request,
  ) => Response | Promise<Response>
  onRequest?: (endpoint: Endpoint, url: URL) => void
}

function setupTelemetryMock({
  tripId = 11,
  telemetry = {
    trip_id: tripId,
    total: spikeSamples.length,
    items: spikeSamples,
  },
  telemetryHandler,
  onRequest,
}: TelemetryMockOptions = {}) {
  server.use(
    http.get(apiUrl(`/trips/${tripId}/telemetry`), ({ request }) => {
      const url = new URL(request.url)
      onRequest?.("telemetry", url)
      return telemetryHandler
        ? telemetryHandler(request)
        : HttpResponse.json(telemetry)
    }),
  )
}

function chartFigures() {
  return screen.getAllByRole("figure")
}

describe("TelemetryCharts", () => {
  beforeEach(() => {
    captured.charts.length = 0
    captured.yAxes.length = 0
    captured.xAxes.length = 0
    captured.tooltips.length = 0
  })

  it("requests max_points and renders four charts with headings, units and raw spikes", async () => {
    let requestedUrl: URL | undefined
    setupTelemetryMock({
      onRequest: (_endpoint, url) => {
        requestedUrl = url
      },
    })

    renderWithProviders(<TelemetryCharts tripId={11} />)

    expect(
      await screen.findByRole("heading", { name: "Telemetria" }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /Przebiegi parametrów silnika i pojazdu w czasie trasy/,
      ),
    ).toBeInTheDocument()

    const expectedCharts = [
      ["Obroty silnika", "obr./min"],
      ["Prędkość", "km/h"],
      ["Temperatura płynu chłodzącego", "°C"],
      ["Obciążenie silnika", "%"],
    ] as const

    await screen.findByRole("img", {
      name: "Obroty silnika (obr./min)",
    })

    for (const [title, unit] of expectedCharts) {
      const heading = screen.getByRole("heading", { name: title })
      const figure = heading.closest("figure")
      expect(figure).not.toBeNull()
      expect(within(figure as HTMLElement).getByText(unit)).toBeInTheDocument()
      expect(
        within(figure as HTMLElement).getByRole("img", {
          name: `${title} (${unit})`,
        }),
      ).toBeInTheDocument()
    }

    expect(chartFigures()).toHaveLength(4)
    expect(
      document.querySelectorAll(".recharts-responsive-container"),
    ).toHaveLength(4)

    expect(requestedUrl?.searchParams.get("max_points")).toBe(
      String(TELEMETRY_MAX_POINTS),
    )
    expect(requestedUrl?.searchParams.get("max_points")).toBe("300")

    expect(captured.charts).toHaveLength(4)
    for (const chart of captured.charts) {
      expect(chart.role).toBe("img")
      expect(chart.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ coolant_temp: -40 }),
          expect.objectContaining({ coolant_temp: 125 }),
        ]),
      )
      expect(
        (chart.data as TelemetrySample[]).map((sample) => sample.coolant_temp),
      ).toEqual([90, -40, 125])
    }

    expect(captured.yAxes).toHaveLength(4)
    for (const yAxis of captured.yAxes) {
      expect(yAxis.domain).toEqual(["auto", "auto"])
      expect(yAxis.allowDataOverflow).toBe(false)
    }

    expect(captured.xAxes).toHaveLength(4)
    const firstXAxis = captured.xAxes[0]
    expect(firstXAxis?.dataKey).toBe("t")
    expect(firstXAxis?.tickFormat?.(0)).toBe("0:00")
    expect(firstXAxis?.tickFormat?.(30)).toBe("0:30")
    expect(firstXAxis?.tickFormat?.(75)).toBe("1:15")

    expect(captured.tooltips).toHaveLength(4)
    expect(captured.tooltips[0]?.labelFormat?.(30)).toBe("Czas: 0:30")

    expect(screen.queryByText(/downsampling/i)).not.toBeInTheDocument()
    expect(screen.queryByText("Brak próbek telemetrii")).not.toBeInTheDocument()
  })

  it("shows the downsampling notice when fewer items than total are returned", async () => {
    setupTelemetryMock({
      telemetry: {
        trip_id: 11,
        total: 1200,
        items: spikeSamples,
      },
    })

    renderWithProviders(<TelemetryCharts tripId={11} />)

    expect(
      await screen.findByText(
        "Wyświetlono 3 z 1200 próbek (downsampling).",
      ),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole("img", { name: "Obroty silnika (obr./min)" }),
    ).toBeInTheDocument()
  })

  it("does not show the downsampling notice when all items are returned", async () => {
    setupTelemetryMock({
      telemetry: {
        trip_id: 11,
        total: 3,
        items: spikeSamples,
      },
    })

    renderWithProviders(<TelemetryCharts tripId={11} />)

    expect(
      await screen.findByRole("img", { name: "Obroty silnika (obr./min)" }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/downsampling/i)).not.toBeInTheDocument()
  })

  it("shows the empty state when telemetry has no samples", async () => {
    setupTelemetryMock({
      telemetry: {
        trip_id: 11,
        total: 0,
        items: [],
      },
    })

    renderWithProviders(<TelemetryCharts tripId={11} />)

    expect(
      await screen.findByText("Brak próbek telemetrii"),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("heading", { name: "Telemetria" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("figure")).not.toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("shows a retryable error and recovers after retrying", async () => {
    const user = userEvent.setup()
    let calls = 0
    const requestedUrls: URL[] = []
    setupTelemetryMock({
      onRequest: (_endpoint, url) => {
        requestedUrls.push(url)
      },
      telemetryHandler: () => {
        calls += 1
        return calls === 1
          ? problemResponse(500)
          : HttpResponse.json({
              trip_id: 11,
              total: spikeSamples.length,
              items: spikeSamples,
            } satisfies TelemetryResponse)
      },
    })

    renderWithProviders(<TelemetryCharts tripId={11} />)

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Nie udało się wczytać telemetrii")

    await user.click(
      screen.getByRole("button", { name: "Spróbuj ponownie" }),
    )

    expect(
      await screen.findByRole("img", { name: "Obroty silnika (obr./min)" }),
    ).toBeInTheDocument()
    expect(calls).toBe(2)
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(
      requestedUrls.every(
        (url) => url.searchParams.get("max_points") === "300",
      ),
    ).toBe(true)
  })

  it("shows a loading status with a Polish screen-reader label", async () => {
    let resolveTelemetry!: (response: Response) => void
    const pendingTelemetry = new Promise<Response>((resolve) => {
      resolveTelemetry = resolve
    })
    setupTelemetryMock({
      telemetryHandler: () => pendingTelemetry,
    })

    renderWithProviders(<TelemetryCharts tripId={11} />)

    expect(screen.getByRole("status")).toHaveTextContent(
      "Wczytywanie telemetrii…",
    )
    expect(
      screen.getByRole("heading", { name: "Telemetria" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("figure")).not.toBeInTheDocument()

    await act(async () => {
      resolveTelemetry(
        HttpResponse.json({
          trip_id: 11,
          total: spikeSamples.length,
          items: spikeSamples,
        } satisfies TelemetryResponse),
      )
    })

    expect(
      await screen.findByRole("img", { name: "Obroty silnika (obr./min)" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
  })

  it("renders a single-sample response with an outlier without crashing", async () => {
    const singleSample: TelemetrySample[] = [
      { t: 0, rpm: 0, speed: 0, coolant_temp: -40, load: 0 },
    ]
    setupTelemetryMock({
      telemetry: {
        trip_id: 11,
        total: 1,
        items: singleSample,
      },
    })

    renderWithProviders(<TelemetryCharts tripId={11} />)

    expect(
      await screen.findByRole("img", {
        name: "Temperatura płynu chłodzącego (°C)",
      }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(chartFigures()).toHaveLength(4)
    expect(captured.charts).toHaveLength(4)
    for (const chart of captured.charts) {
      expect(chart.data).toEqual(singleSample)
    }
  })
})
