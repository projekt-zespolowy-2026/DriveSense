import { useState } from "react"

import { useUpdateDevice } from "@/api/generated"
import type { Device, DeviceStatus } from "@/api/generated/model"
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
import { toast } from "@/components/ui/toast"

import { mapUpdateDeviceError } from "./device-errors"

export interface DeviceStatusDialogProps {
  device: Device
  targetStatus: DeviceStatus
  onClose: () => void
  onUpdated: (device: Device) => void
  onRefreshList: () => void
}

export function DeviceStatusDialog({
  device,
  targetStatus,
  onClose,
  onUpdated,
  onRefreshList,
}: DeviceStatusDialogProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const isRevoking = targetStatus === "revoked"

  const mutation = useUpdateDevice({
    mutation: {
      onSuccess: (updated) => {
        toast.add({
          type: "success",
          title: isRevoking
            ? "Urządzenie odwołane"
            : "Urządzenie przywrócone",
          description: isRevoking
            ? `Urządzenie ${updated.device_id} zostało odwołane.`
            : `Urządzenie ${updated.device_id} zostało przywrócone.`,
        })
        onUpdated(updated)
      },
      onError: (error) => {
        const { refreshList, ...errors } = mapUpdateDeviceError(error)
        if (refreshList) {
          onRefreshList()
        }
        setFormError(errors.form ?? errors.status ?? null)
      },
    },
  })

  const isSubmitting = mutation.isPending

  function handleConfirm() {
    setFormError(null)
    mutation.mutate({
      devicePk: device.id,
      data: { status: targetStatus },
    })
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && !isSubmitting) {
      onClose()
    }
  }

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={!isSubmitting}>
        <div
          aria-busy={isSubmitting || undefined}
          className="flex flex-col gap-6"
        >
          <DialogHeader>
            <DialogTitle>
              {isRevoking
                ? "Odwołać urządzenie?"
                : "Przywrócić urządzenie?"}
            </DialogTitle>
            <DialogDescription>
              {isRevoking
                ? `Urządzenie ${device.device_id} zostanie odwołane. Ingest tras z tym urządzeniem będzie odrzucany (403).`
                : `Urządzenie ${device.device_id} zostanie ponownie aktywne.`}
            </DialogDescription>
          </DialogHeader>

          {!isRevoking && (
            <Alert variant="destructive">
              <AlertTitle>Stary token znów zadziała</AlertTitle>
              <AlertDescription>
                Przywrócenie urządzenia ponownie włącza jego dotychczasowy
                token. Jeśli token został ujawniony, najpierw wygeneruj nowy
                token.
              </AlertDescription>
            </Alert>
          )}

          {formError && (
            <Alert variant="destructive">
              <AlertTitle>Nie udało się zmienić statusu</AlertTitle>
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={onClose}
            >
              Anuluj
            </Button>
            <Button
              type="button"
              variant={isRevoking ? "destructive" : "default"}
              disabled={isSubmitting}
              onClick={handleConfirm}
            >
              {isRevoking
                ? "Odwołaj urządzenie"
                : "Przywróć urządzenie"}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}
