import type {
  HealthPenalty,
  HealthReport,
} from "@/api/generated/model"
import { useGetTripHealth } from "@/api/generated"
import { isProblemError } from "@/api/problem"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDateTime } from "@/lib/trip-format"
import { cn } from "@/lib/utils"

export interface HealthScoreCardProps {
  tripId: number
}

type HealthBand = "good" | "warning" | "critical"

interface HealthBandConfig {
  label: string
  className: string
}

const HEALTH_BAND_CONFIG: Record<HealthBand, HealthBandConfig> = {
  good: {
    label: "Dobry",
    className:
      "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-50",
  },
  warning: {
    label: "Wymaga uwagi",
    className:
      "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-50",
  },
  critical: {
    label: "Krytyczny",
    className:
      "border-red-300 bg-red-50 text-red-950 dark:border-red-700 dark:bg-red-950/50 dark:text-red-50",
  },
}

function getHealthBand(score: number): HealthBand {
  if (score >= 80) {
    return "good"
  }
  if (score >= 50) {
    return "warning"
  }
  return "critical"
}

function HealthScoreLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-4"
    >
      <span className="sr-only">Wczytywanie oceny zdrowia trasy…</span>
      <Skeleton aria-hidden="true" className="h-20 w-full" />
      <div aria-hidden="true" className="flex flex-col gap-2">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="h-4 w-60 max-w-full" />
      </div>
    </div>
  )
}

function HealthScoreUnavailable() {
  return (
    <div className="flex flex-col gap-1">
      <h2 className="font-heading text-base font-semibold tracking-wider uppercase">
        Analiza niedostępna
      </h2>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Raport zdrowia tej trasy nie jest jeszcze dostępny. Szczegóły analizy
        pojawią się, gdy raport zostanie wygenerowany.
      </p>
    </div>
  )
}

function PenaltyList({ penalties }: { penalties: HealthPenalty[] }) {
  if (penalties.length === 0) {
    return <p className="text-sm text-muted-foreground">Brak naliczonych kar</p>
  }

  return (
    <ul className="divide-y divide-border border-y border-border">
      {penalties.map((penalty, index) => (
        <li
          key={`${penalty.rule}-${index}`}
          className="flex items-start justify-between gap-4 py-2"
        >
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm break-words">{penalty.description}</span>
            <span className="font-mono text-xs break-all text-muted-foreground">
              {penalty.rule}
            </span>
          </div>
          <span className="shrink-0 text-sm font-semibold tabular-nums text-destructive">
            -{penalty.points} pkt
          </span>
        </li>
      ))}
    </ul>
  )
}

function HealthScoreReport({ report }: { report: HealthReport }) {
  const band = getHealthBand(report.score)
  const bandConfig = HEALTH_BAND_CONFIG[band]

  return (
    <div className="flex flex-col gap-5">
      <div
        data-testid="health-score"
        data-band={band}
        className={cn(
          "flex flex-col gap-1 border px-4 py-3",
          bandConfig.className,
        )}
      >
        <p className="font-heading text-3xl font-semibold tabular-nums">
          {report.score}/100
        </p>
        <p className="text-sm font-semibold">{bandConfig.label}</p>
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
          Naliczone kary
        </h2>
        <PenaltyList penalties={report.penalties} />
      </div>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Wersja modelu
          </dt>
          <dd className="text-sm break-words">{report.model_version}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Wygenerowano
          </dt>
          <dd className="text-sm">{formatDateTime(report.created_at)}</dd>
        </div>
      </dl>
    </div>
  )
}

export function HealthScoreCard({ tripId }: HealthScoreCardProps) {
  const healthQuery = useGetTripHealth(tripId)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Health Score</CardTitle>
        <CardDescription>Wynik analizy stanu technicznego trasy.</CardDescription>
      </CardHeader>
      <CardContent>
        {healthQuery.isPending ? (
          <HealthScoreLoading />
        ) : healthQuery.isError ? (
          isProblemError(healthQuery.error) && healthQuery.error.status === 404 ? (
            <HealthScoreUnavailable />
          ) : (
            <div className="flex flex-col gap-4">
              <Alert variant="destructive">
                <AlertTitle>Nie udało się wczytać Health Score</AlertTitle>
                <AlertDescription>
                  Wystąpił problem z pobraniem analizy stanu trasy. Spróbuj
                  ponownie.
                </AlertDescription>
              </Alert>
              <Button
                type="button"
                className="w-fit"
                disabled={healthQuery.isFetching}
                aria-busy={healthQuery.isFetching || undefined}
                onClick={() => {
                  void healthQuery.refetch()
                }}
              >
                Spróbuj ponownie
              </Button>
            </div>
          )
        ) : healthQuery.data ? (
          <HealthScoreReport report={healthQuery.data} />
        ) : (
          <HealthScoreLoading />
        )}
      </CardContent>
    </Card>
  )
}
