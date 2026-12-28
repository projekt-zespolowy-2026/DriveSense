import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

export interface RetryableAlertProps {
  title: string
  description: string
  isFetching: boolean
  onRetry: () => void
}

export function RetryableAlert({
  title,
  description,
  isFetching,
  onRetry,
}: RetryableAlertProps) {
  return (
    <div className="flex flex-col gap-4">
      <Alert variant="destructive">
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>{description}</AlertDescription>
      </Alert>
      <Button
        type="button"
        className="w-fit"
        disabled={isFetching}
        aria-busy={isFetching || undefined}
        onClick={onRetry}
      >
        Spróbuj ponownie
      </Button>
    </div>
  )
}
