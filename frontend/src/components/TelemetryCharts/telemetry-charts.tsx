import { useId } from "react"
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

import { useGetTripTelemetry } from "@/api/generated"
import type { TelemetrySample } from "@/api/generated/model"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { TELEMETRY_MAX_POINTS } from "@/lib/trip-format"

export interface TelemetryChartsProps {
  tripId: number
}

const CHART_HEIGHT = 220
const INITIAL_CHART_DIMENSION = { width: 640, height: CHART_HEIGHT }

type TelemetryMetricKey = "rpm" | "speed" | "coolant_temp" | "load"

interface TelemetryChartConfig {
  key: TelemetryMetricKey
  title: string
  unit: string
  color: string
}

const TELEMETRY_CHARTS: readonly TelemetryChartConfig[] = [
  {
    key: "rpm",
    title: "Obroty silnika",
    unit: "obr./min",
    color: "var(--chart-1)",
  },
  {
    key: "speed",
    title: "Prędkość",
    unit: "km/h",
    color: "var(--chart-2)",
  },
  {
    key: "coolant_temp",
    title: "Temperatura płynu chłodzącego",
    unit: "°C",
    color: "var(--chart-3)",
  },
  {
    key: "load",
    title: "Obciążenie silnika",
    unit: "%",
    color: "var(--chart-4)",
  },
]

const numberFormatter = new Intl.NumberFormat("pl-PL", {
  maximumFractionDigits: 1,
})

function formatTelemetryValue(value: number): string {
  if (!Number.isFinite(value)) {
    return "—"
  }
  return numberFormatter.format(value)
}

function formatTelemetryTime(value: number): string {
  if (!Number.isFinite(value)) {
    return ""
  }
  const totalSeconds = Math.max(0, Math.round(value))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, "0")}`
}

function TelemetrySectionHeader() {
  return (
    <CardHeader>
      <h2 className="font-heading text-lg font-semibold tracking-wider uppercase">
        Telemetria
      </h2>
      <CardDescription>
        Przebiegi parametrów silnika i pojazdu w czasie trasy. Oś czasu pokazuje
        sekundy od początku trasy, a wartości są prezentowane bez filtrowania.
      </CardDescription>
    </CardHeader>
  )
}

function TelemetryChart({
  metric,
  items,
}: {
  metric: TelemetryChartConfig
  items: TelemetrySample[]
}) {
  const headingId = useId()

  return (
    <figure
      aria-labelledby={headingId}
      className="flex flex-col gap-3 rounded-md border border-border p-4"
    >
      <figcaption
        id={headingId}
        className="flex items-baseline justify-between gap-3"
      >
        <h3 className="font-heading text-base font-semibold tracking-wide uppercase">
          {metric.title}
        </h3>
        <span className="shrink-0 text-xs font-medium text-muted-foreground">
          {metric.unit}
        </span>
      </figcaption>
      <div className="w-full">
        <ResponsiveContainer
          width="100%"
          height={CHART_HEIGHT}
          initialDimension={INITIAL_CHART_DIMENSION}
        >
          <LineChart
            data={items}
            margin={{ top: 8, right: 16, bottom: 8, left: 0 }}
            role="img"
            title={`${metric.title} (${metric.unit})`}
            desc={`Wykres parametru ${metric.title} w czasie trasy, jednostka: ${metric.unit}.`}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="var(--border)"
              vertical={false}
            />
            <XAxis
              dataKey="t"
              tickFormatter={(value) => formatTelemetryTime(Number(value))}
              tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              minTickGap={24}
            />
            <YAxis
              domain={["auto", "auto"]}
              allowDataOverflow={false}
              width={64}
              tickFormatter={(value) => formatTelemetryValue(Number(value))}
              tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{
                stroke: "var(--muted-foreground)",
                strokeDasharray: "3 3",
              }}
              contentStyle={{
                backgroundColor: "var(--card)",
                borderColor: "var(--border)",
                color: "var(--card-foreground)",
                fontSize: "0.75rem",
              }}
              labelStyle={{ color: "var(--muted-foreground)" }}
              itemStyle={{ color: "var(--card-foreground)" }}
              labelFormatter={(label) =>
                `Czas: ${formatTelemetryTime(Number(label))}`
              }
              formatter={(value) =>
                typeof value === "number"
                  ? formatTelemetryValue(value)
                  : String(value ?? "—")
              }
            />
            <Line
              type="monotone"
              dataKey={metric.key}
              name={metric.title}
              unit={` ${metric.unit}`}
              stroke={metric.color}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  )
}

function TelemetryLoadingCard() {
  return (
    <Card>
      <TelemetrySectionHeader />
      <CardContent>
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col gap-4"
        >
          <span className="sr-only">Wczytywanie telemetrii…</span>
          <div
            aria-hidden="true"
            className="grid grid-cols-1 gap-4 lg:grid-cols-2"
          >
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-[260px] w-full" />
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export function TelemetryCharts({ tripId }: TelemetryChartsProps) {
  const telemetryQuery = useGetTripTelemetry(tripId, {
    max_points: TELEMETRY_MAX_POINTS,
  })

  if (telemetryQuery.isPending) {
    return <TelemetryLoadingCard />
  }

  if (telemetryQuery.isError) {
    return (
      <Card>
        <TelemetrySectionHeader />
        <CardContent className="flex flex-col gap-4">
          <Alert variant="destructive">
            <AlertTitle>Nie udało się wczytać telemetrii</AlertTitle>
            <AlertDescription>
              Wystąpił problem z pobraniem danych telemetrii trasy. Spróbuj
              ponownie.
            </AlertDescription>
          </Alert>
          <Button
            type="button"
            className="w-fit"
            disabled={telemetryQuery.isFetching}
            aria-busy={telemetryQuery.isFetching || undefined}
            onClick={() => {
              void telemetryQuery.refetch()
            }}
          >
            Spróbuj ponownie
          </Button>
        </CardContent>
      </Card>
    )
  }

  const telemetry = telemetryQuery.data

  if (!telemetry) {
    return <TelemetryLoadingCard />
  }

  if (telemetry.items.length === 0) {
    return (
      <Card>
        <TelemetrySectionHeader />
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Brak próbek telemetrii
          </p>
        </CardContent>
      </Card>
    )
  }

  const isDownsampled = telemetry.items.length < telemetry.total

  return (
    <Card>
      <TelemetrySectionHeader />
      <CardContent className="flex flex-col gap-4">
        {isDownsampled && (
          <p className="text-xs text-muted-foreground">
            {`Wyświetlono ${telemetry.items.length} z ${telemetry.total} próbek (downsampling).`}
          </p>
        )}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {TELEMETRY_CHARTS.map((metric) => (
            <TelemetryChart
              key={metric.key}
              metric={metric}
              items={telemetry.items}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
