import { Link, useParams } from "react-router"

import { useGetDtc } from "@/api/generated"
import type { DtcCode } from "@/api/generated/model"
import { isProblemError } from "@/api/problem"
import { getRoleHomePath } from "@/auth/role-home"
import { DtcSeverityBadge } from "@/components/DtcSeverityBadge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { TripRole } from "@/lib/trip-format"
import { cn } from "@/lib/utils"

const BACK_LINK_LABELS: Record<TripRole, string> = {
  driver: "Wróć do panelu kierowcy",
  mechanic: "Wróć do panelu mechanika",
}

function BackToPanelLink({ role }: { role: TripRole }) {
  return (
    <Link
      to={getRoleHomePath(role)}
      className={cn(
        buttonVariants({ variant: "outline", size: "sm" }),
        "w-fit",
      )}
    >
      {BACK_LINK_LABELS[role]}
    </Link>
  )
}

function DtcPageHeader({ role }: { role: TripRole }) {
  return (
    <header className="flex flex-col gap-3">
      <BackToPanelLink role={role} />
      <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
        Kod DTC
      </h1>
    </header>
  )
}

function DtcNotFoundView({ role }: { role: TripRole }) {
  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
          Nie znaleziono kodu DTC
        </h1>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          Kod DTC o podanym oznaczeniu nie istnieje w katalogu.
        </p>
      </header>
      <div>
        <BackToPanelLink role={role} />
      </div>
    </section>
  )
}

function DtcDetailsSkeleton() {
  return (
    <Card>
      <CardContent>
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col gap-4"
        >
          <span className="sr-only">Wczytywanie opisu kodu DTC…</span>
          <Skeleton aria-hidden="true" className="h-7 w-32" />
          <Skeleton aria-hidden="true" className="h-4 w-3/4 max-w-md" />
          <Skeleton aria-hidden="true" className="h-20 w-full" />
        </div>
      </CardContent>
    </Card>
  )
}

function getDtcAdvice(
  entry: DtcCode,
  role: TripRole,
): { title: string; text: string } {
  const mechanicAdvice =
    role === "mechanic" ? entry.mechanic_advice?.trim() : undefined

  if (mechanicAdvice) {
    return { title: "Wskazówka dla mechanika", text: mechanicAdvice }
  }

  return { title: "Wskazówka dla kierowcy", text: entry.driver_advice }
}

function DtcDetailsCard({
  entry,
  role,
}: {
  entry: DtcCode
  role: TripRole
}) {
  const advice = getDtcAdvice(entry, role)

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-3">
          <CardTitle className="font-mono">{entry.code}</CardTitle>
          <DtcSeverityBadge severity={entry.severity} />
        </div>
        <CardDescription className="text-sm break-words text-foreground">
          {entry.description_pl}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <section className="flex flex-col gap-1">
          <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            {advice.title}
          </h2>
          <p className="text-sm leading-relaxed break-words">{advice.text}</p>
        </section>
      </CardContent>
    </Card>
  )
}

function DtcDetailsContent({ code, role }: { code: string; role: TripRole }) {
  const dtcQuery = useGetDtc(code)

  if (dtcQuery.isPending) {
    return (
      <section className="flex flex-col gap-6">
        <DtcPageHeader role={role} />
        <DtcDetailsSkeleton />
      </section>
    )
  }

  if (dtcQuery.isError) {
    if (isProblemError(dtcQuery.error) && dtcQuery.error.status === 404) {
      return <DtcNotFoundView role={role} />
    }

    return (
      <section className="flex flex-col gap-6">
        <DtcPageHeader role={role} />
        <div className="flex flex-col gap-4">
          <Alert variant="destructive">
            <AlertTitle>Nie udało się wczytać kodu DTC</AlertTitle>
            <AlertDescription>
              Wystąpił problem z pobraniem opisu kodu. Spróbuj ponownie.
            </AlertDescription>
          </Alert>
          <Button
            type="button"
            className="w-fit"
            disabled={dtcQuery.isFetching}
            aria-busy={dtcQuery.isFetching || undefined}
            onClick={() => {
              void dtcQuery.refetch()
            }}
          >
            Spróbuj ponownie
          </Button>
        </div>
      </section>
    )
  }

  if (!dtcQuery.data) {
    return (
      <section className="flex flex-col gap-6">
        <DtcPageHeader role={role} />
        <DtcDetailsSkeleton />
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-6">
      <DtcPageHeader role={role} />
      <DtcDetailsCard entry={dtcQuery.data} role={role} />
    </section>
  )
}

export interface DtcDetailsPageProps {
  role: TripRole
}

export function DtcDetailsPage({ role }: DtcDetailsPageProps) {
  const { code: rawCode } = useParams()
  const code = rawCode?.trim() ?? ""

  if (!code) {
    return <DtcNotFoundView role={role} />
  }

  return <DtcDetailsContent code={code} role={role} />
}
