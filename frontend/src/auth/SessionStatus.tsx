import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

export function SessionChecking() {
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

export interface SessionErrorProps {
  onRetry: () => void | Promise<void>
}

export function SessionError({ onRetry }: SessionErrorProps) {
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
            void onRetry()
          }}
        >
          Spróbuj ponownie
        </Button>
      </div>
    </div>
  )
}
