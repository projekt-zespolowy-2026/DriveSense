import type { ReactNode } from "react"
import { Navigate, Outlet } from "react-router"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

import { useAuth } from "./auth-context"

export interface RequireAuthProps {
  children?: ReactNode
}

export function RequireAuth({ children }: RequireAuthProps) {
  const { status, retry } = useAuth()

  if (status === "checking") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-screen items-center justify-center px-4"
      >
        <p className="text-sm text-muted-foreground">Sprawdzanie sesji…</p>
      </div>
    )
  }

  if (status === "error") {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="flex w-full max-w-md flex-col gap-4">
          <Alert variant="destructive">
            <AlertTitle>Nie udało się sprawdzić sesji</AlertTitle>
            <AlertDescription>
              Wystąpił problem z połączeniem z serwerem. Sprawdź połączenie sieciowe
              i spróbuj ponownie.
            </AlertDescription>
          </Alert>
          <Button
            type="button"
            onClick={() => {
              void retry()
            }}
          >
            Spróbuj ponownie
          </Button>
        </div>
      </div>
    )
  }

  if (status === "anonymous") {
    return <Navigate to="/login" replace />
  }

  return <>{children ?? <Outlet />}</>
}
