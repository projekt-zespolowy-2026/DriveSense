import { useState } from "react"

import { useRotateDeviceToken } from "@/api/generated"
import type { Device, DeviceWithToken } from "@/api/generated/model"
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

import { mapRotateDeviceTokenError } from "./device-errors"

export interface RotateDeviceTokenDialogProps {
  device: Device
  onClose: () => void
  onRotated: (device: DeviceWithToken) => void
  onRefreshList: () => void
}

export function RotateDeviceTokenDialog({
  device,
  onClose,
  onRotated,
  onRefreshList,
}: RotateDeviceTokenDialogProps) {
  const [formError, setFormError] = useState<string | null>(null)

  const mutation = useRotateDeviceToken({
    mutation: {
      onSuccess: (updated) => {
        toast.add({
          type: "success",
          title: "Nowy token wygenerowany",
          description: `Token urządzenia ${updated.device_id} został zaktualizowany.`,
        })
        onRotated(updated)
      },
      onError: (error) => {
        const { refreshList, form } = mapRotateDeviceTokenError(error)
        if (refreshList) {
          onRefreshList()
        }
        setFormError(form ?? null)
      },
    },
  })

  const isSubmitting = mutation.isPending

  function handleConfirm() {
    setFormError(null)
    mutation.mutate({ devicePk: device.id })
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
            <DialogTitle>Wygenerować nowy token?</DialogTitle>
            <DialogDescription>
              Nowy token dla urządzenia {device.device_id} zastąpi dotychczasowy.
              Stary token natychmiast przestanie działać.
            </DialogDescription>
          </DialogHeader>

          {formError && (
            <Alert variant="destructive">
              <AlertTitle>Nie udało się wygenerować tokenu</AlertTitle>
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
              variant="destructive"
              disabled={isSubmitting}
              onClick={handleConfirm}
            >
              Wygeneruj nowy token
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}
