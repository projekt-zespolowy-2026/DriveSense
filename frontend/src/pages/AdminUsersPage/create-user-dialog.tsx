import { useState, type FormEvent } from "react"

import { useCreateUser } from "@/api/generated"
import type { User, UserRole } from "@/api/generated/model"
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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/toast"

import {
  mapCreateUserError,
  type CreateUserFormErrors,
} from "./user-errors"
import { createUserSchema, USER_ROLES } from "./user-schema"

export interface CreateUserDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (user: User) => void
}

export function CreateUserDialog({
  open,
  onOpenChange,
  onCreated,
}: CreateUserDialogProps) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [role, setRole] = useState<UserRole>("driver")
  const [errors, setErrors] = useState<CreateUserFormErrors>({})

  const mutation = useCreateUser({
    mutation: {
      onSuccess: (user) => {
        toast.add({
          type: "success",
          title: "Użytkownik utworzony",
          description: `Konto ${user.email} zostało utworzone.`,
        })
        clearFields()
        onCreated(user)
      },
      onError: (error) => {
        setErrors(mapCreateUserError(error))
      },
    },
  })

  const isSubmitting = mutation.isPending

  function clearFields() {
    setEmail("")
    setPassword("")
    setRole("driver")
    setErrors({})
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && isSubmitting) {
      return
    }
    if (!nextOpen) {
      clearFields()
      mutation.reset()
    }
    onOpenChange(nextOpen)
  }

  function clearFieldError(field: keyof CreateUserFormErrors) {
    setErrors((current) => {
      if (!current[field] && !current.form) {
        return current
      }
      return { ...current, [field]: undefined, form: undefined }
    })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting) {
      return
    }

    const parsed = createUserSchema.safeParse({ email, password, role })
    if (!parsed.success) {
      const fieldErrors: CreateUserFormErrors = {}
      for (const issue of parsed.error.issues) {
        const field = issue.path[0]
        if (
          (field === "email" ||
            field === "password" ||
            field === "role") &&
          !fieldErrors[field]
        ) {
          fieldErrors[field] = issue.message
        }
      }
      setErrors(fieldErrors)
      return
    }

    setErrors({})
    mutation.mutate({ data: parsed.data })
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={!isSubmitting}>
        <form
          noValidate
          aria-busy={isSubmitting || undefined}
          className="flex flex-col gap-6"
          onSubmit={handleSubmit}
        >
          <DialogHeader>
            <DialogTitle>Dodaj użytkownika</DialogTitle>
            <DialogDescription>
              Utwórz konto użytkownika i nadaj mu rolę. Hasło musi mieć co
              najmniej 12 znaków.
            </DialogDescription>
          </DialogHeader>

          {errors.form && (
            <Alert variant="destructive">
              <AlertTitle>Nie udało się utworzyć użytkownika</AlertTitle>
              <AlertDescription>{errors.form}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-user-email">E-mail</Label>
              <Input
                id="create-user-email"
                type="email"
                autoComplete="off"
                value={email}
                disabled={isSubmitting}
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={
                  errors.email ? "create-user-email-error" : undefined
                }
                onChange={(event) => {
                  setEmail(event.target.value)
                  clearFieldError("email")
                }}
              />
              {errors.email && (
                <p
                  id="create-user-email-error"
                  className="text-xs text-destructive"
                >
                  {errors.email}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-user-password">Hasło</Label>
              <Input
                id="create-user-password"
                type="password"
                autoComplete="new-password"
                value={password}
                disabled={isSubmitting}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={
                  errors.password
                    ? "create-user-password-hint create-user-password-error"
                    : "create-user-password-hint"
                }
                onChange={(event) => {
                  setPassword(event.target.value)
                  clearFieldError("password")
                }}
              />
              <p
                id="create-user-password-hint"
                className="text-xs text-muted-foreground"
              >
                Co najmniej 12 znaków, maksymalnie 128 znaków.
              </p>
              {errors.password && (
                <p
                  id="create-user-password-error"
                  className="text-xs text-destructive"
                >
                  {errors.password}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-user-role">Rola</Label>
              <select
                id="create-user-role"
                value={role}
                disabled={isSubmitting}
                aria-invalid={errors.role ? true : undefined}
                aria-describedby={
                  errors.role ? "create-user-role-error" : undefined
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
              {errors.role && (
                <p
                  id="create-user-role-error"
                  className="text-xs text-destructive"
                >
                  {errors.role}
                </p>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={() => handleOpenChange(false)}
            >
              Anuluj
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              Utwórz użytkownika
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
