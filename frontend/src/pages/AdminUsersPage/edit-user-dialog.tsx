import { useState, type FormEvent } from "react"

import { useUpdateUser } from "@/api/generated"
import type {
  User,
  UserRole,
  UserStatus,
  UserUpdate,
} from "@/api/generated/model"
import { getRoleLabel } from "@/auth/navigation"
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
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/toast"
import { USER_STATUSES, USER_STATUS_LABELS } from "@/lib/user-format"

import { mapUpdateUserError, type UpdateUserFormErrors } from "./user-errors"
import { USER_ROLES } from "./user-schema"

export interface EditUserDialogProps {
  user: User
  onClose: () => void
  onUpdated: (user: User) => void
  onRefreshList: () => void
}

export function EditUserDialog({
  user,
  onClose,
  onUpdated,
  onRefreshList,
}: EditUserDialogProps) {
  const [role, setRole] = useState<UserRole>(user.role)
  const [status, setStatus] = useState<UserStatus>(user.status)
  const [errors, setErrors] = useState<UpdateUserFormErrors>({})
  const [step, setStep] = useState<"edit" | "confirm">("edit")

  const roleChanged = role !== user.role
  const statusChanged = status !== user.status
  const hasChanges = roleChanged || statusChanged
  const willDisable = statusChanged && status === "disabled"

  const mutation = useUpdateUser({
    mutation: {
      onSuccess: (updated) => {
        let description = `Zmiany dla ${updated.email} zostały zapisane.`
        if (status === "disabled") {
          description = `Konto ${updated.email} zostało wyłączone.`
        } else if (user.status === "disabled" && status === "active") {
          description = `Konto ${updated.email} zostało włączone.`
        } else if (roleChanged) {
          description = `Rola użytkownika ${updated.email} została zmieniona.`
        }
        toast.add({
          type: "success",
          title: "Użytkownik zaktualizowany",
          description,
        })
        onUpdated(updated)
      },
      onError: (error) => {
        const { refreshList, ...formErrors } = mapUpdateUserError(error)
        if (refreshList) {
          onRefreshList()
        }
        setErrors(formErrors)
        setStep("edit")
      },
    },
  })

  const isSubmitting = mutation.isPending

  function buildPayload(): UserUpdate {
    const data: UserUpdate = {}
    if (roleChanged) {
      data.role = role
    }
    if (statusChanged) {
      data.status = status
    }
    return data
  }

  function submitUpdate() {
    const data = buildPayload()
    if (Object.keys(data).length === 0) {
      return
    }
    setErrors({})
    mutation.mutate({ userId: user.id, data })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting || !hasChanges) {
      return
    }

    if (willDisable) {
      setErrors({})
      setStep("confirm")
      return
    }

    submitUpdate()
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && isSubmitting) {
      return
    }
    if (!nextOpen) {
      onClose()
    }
  }

  function clearFieldError(field: "role" | "status") {
    setErrors((current) => {
      if (!current[field] && !current.form) {
        return current
      }
      return { ...current, [field]: undefined, form: undefined }
    })
  }

  const submitLabel =
    !roleChanged && statusChanged && status === "active"
      ? "Włącz konto"
      : "Zapisz"

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={!isSubmitting}>
        {step === "confirm" ? (
          <div
            aria-busy={isSubmitting || undefined}
            className="flex flex-col gap-6"
          >
            <DialogHeader>
              <DialogTitle>Wyłączyć konto?</DialogTitle>
              <DialogDescription>
                Konto {user.email} zostanie natychmiast wyłączone. Użytkownik
                straci dostęp do panelu i nie będzie mógł się zalogować.
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-col gap-2 border p-4 text-sm">
              <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Podsumowanie zmian
              </span>
              <ul className="flex list-disc flex-col gap-1 pl-5">
                {roleChanged && (
                  <li>
                    Rola: {getRoleLabel(user.role)} → {getRoleLabel(role)}
                  </li>
                )}
                <li>Status: {USER_STATUS_LABELS.active} → {USER_STATUS_LABELS.disabled}</li>
              </ul>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => {
                  setErrors({})
                  setStep("edit")
                }}
              >
                Anuluj
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={isSubmitting}
                onClick={submitUpdate}
              >
                Wyłącz konto
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            noValidate
            aria-busy={isSubmitting || undefined}
            className="flex flex-col gap-6"
            onSubmit={handleSubmit}
          >
            <DialogHeader>
              <DialogTitle>Edytuj użytkownika</DialogTitle>
              <DialogDescription>
                Zmień rolę lub status konta {user.email}.
              </DialogDescription>
            </DialogHeader>

            {errors.form && (
              <Alert variant="destructive">
                <AlertTitle>Nie udało się zapisać zmian</AlertTitle>
                <AlertDescription>{errors.form}</AlertDescription>
              </Alert>
            )}

            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-user-role">Rola</Label>
                <select
                  id="edit-user-role"
                  value={role}
                  disabled={isSubmitting}
                  aria-invalid={errors.role ? true : undefined}
                  aria-describedby={
                    errors.role
                      ? "edit-user-role-hint edit-user-role-error"
                      : "edit-user-role-hint"
                  }
                  className="h-10 w-full min-w-0 border border-transparent border-b-input bg-transparent px-0 py-1 text-base transition-[color,border-color] outline-none focus-visible:border-b-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
                  onChange={(event) => {
                    setRole(event.target.value as UserRole)
                    clearFieldError("role")
                  }}
                >
                  {USER_ROLES.map((value) => (
                    <option key={value} value={value}>
                      {getRoleLabel(value)}
                    </option>
                  ))}
                </select>
                <p
                  id="edit-user-role-hint"
                  className="text-xs text-muted-foreground"
                >
                  Zmiana roli unieważnia bieżący token dostępowy użytkownika.
                  Nowa rola zacznie obowiązywać przy najbliższym odświeżeniu
                  sesji.
                </p>
                {errors.role && (
                  <p
                    id="edit-user-role-error"
                    className="text-xs text-destructive"
                  >
                    {errors.role}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-user-status">Status</Label>
                <select
                  id="edit-user-status"
                  value={status}
                  disabled={isSubmitting}
                  aria-invalid={errors.status ? true : undefined}
                  aria-describedby={
                    errors.status ? "edit-user-status-error" : undefined
                  }
                  className="h-10 w-full min-w-0 border border-transparent border-b-input bg-transparent px-0 py-1 text-base transition-[color,border-color] outline-none focus-visible:border-b-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
                  onChange={(event) => {
                    setStatus(event.target.value as UserStatus)
                    clearFieldError("status")
                  }}
                >
                  {USER_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {USER_STATUS_LABELS[value]}
                    </option>
                  ))}
                </select>
                {errors.status && (
                  <p
                    id="edit-user-status-error"
                    className="text-xs text-destructive"
                  >
                    {errors.status}
                  </p>
                )}
              </div>
            </div>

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
                type="submit"
                disabled={isSubmitting || !hasChanges}
              >
                {submitLabel}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
