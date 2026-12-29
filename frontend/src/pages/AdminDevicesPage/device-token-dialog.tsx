import { useState } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export interface DeviceTokenDialogProps {
  deviceId: string
  token: string
  onClose: () => void
}

export const TOKEN_COPY_ERROR =
  "Nie udało się skopiować tokenu. Zaznacz go i skopiuj ręcznie."

export function DeviceTokenDialog({
  deviceId,
  token,
  onClose,
}: DeviceTokenDialogProps) {
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)

  async function handleCopy() {
    setCopyError(null)
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable")
      }
      await navigator.clipboard.writeText(token)
      setCopied(true)
    } catch {
      setCopied(false)
      setCopyError(TOKEN_COPY_ERROR)
    }
  }

  return (
    <Dialog open onOpenChange={() => {}}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Token urządzenia</DialogTitle>
          <DialogDescription>
            Token dla urządzenia {deviceId}. Skopiuj go teraz i zapisz w
            bezpiecznym miejscu.
          </DialogDescription>
        </DialogHeader>

        <Alert variant="destructive">
          <AlertTitle>Token widoczny tylko teraz</AlertTitle>
          <AlertDescription>
            Po zamknięciu tego okna nie da się ponownie odczytać tokenu. W
            razie zgubienia pozostaje wygenerowanie nowego tokenu.
          </AlertDescription>
        </Alert>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="device-token-value">Token</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="device-token-value"
              type="text"
              readOnly
              value={token}
              className="font-mono"
              onFocus={(event) => event.currentTarget.select()}
            />
            <Button
              type="button"
              variant="outline"
              className="sm:w-fit"
              onClick={() => {
                void handleCopy()
              }}
            >
              {copied ? "Skopiowano" : "Kopiuj token"}
            </Button>
          </div>
          {copyError && (
            <p role="alert" className="text-xs text-destructive">
              {copyError}
            </p>
          )}
          {copied && (
            <p role="status" className="text-xs text-muted-foreground">
              Token skopiowany do schowka.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" onClick={onClose}>
            Zamknij, zapisałem token
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
