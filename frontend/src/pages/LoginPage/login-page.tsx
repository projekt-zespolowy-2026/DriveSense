import { useState, type FormEvent } from "react"
import { Navigate, useLocation, useNavigate } from "react-router"

import { useAuth } from "@/auth/auth-context"
import {
  getReturnToFromSearch,
  resolvePostLoginPath,
} from "@/auth/return-to"
import { SessionChecking } from "@/auth/SessionStatus"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import { mapLoginError, type LoginFormErrors } from "./login-errors"
import { loginSchema } from "./login-schema"

export function LoginPage() {
  const { status, user, reason, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const returnTo = getReturnToFromSearch(location.search)

  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [errors, setErrors] = useState<LoginFormErrors>({})
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (status === "checking") {
    return <SessionChecking />
  }

  if (status === "authenticated" && user) {
    return <Navigate to={resolvePostLoginPath(user.role, returnTo)} replace />
  }

  const showExpiredAlert = status === "anonymous" && reason === "expired"

  function clearFieldError(field: "email" | "password") {
    setErrors((current) => {
      if (!current[field] && !current.form) {
        return current
      }
      return { ...current, [field]: undefined, form: undefined }
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting) {
      return
    }

    const parsed = loginSchema.safeParse({ email, password })
    if (!parsed.success) {
      const fieldErrors: LoginFormErrors = {}
      for (const issue of parsed.error.issues) {
        const field = issue.path[0]
        if (field === "email" && !fieldErrors.email) {
          fieldErrors.email = issue.message
        } else if (field === "password" && !fieldErrors.password) {
          fieldErrors.password = issue.message
        }
      }
      setErrors(fieldErrors)
      return
    }

    setErrors({})
    setIsSubmitting(true)

    try {
      const result = await login(parsed.data.email, parsed.data.password)
      if (result.ok) {
        navigate(resolvePostLoginPath(result.user.role, returnTo), {
          replace: true,
        })
        return
      }
      setErrors(mapLoginError(result.error))
      setIsSubmitting(false)
    } catch (error) {
      setErrors(mapLoginError(error))
      setIsSubmitting(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <header className="mb-6 flex flex-col gap-2">
          <p className="font-heading text-sm font-bold tracking-[0.2em] uppercase">
            DriveSense
          </p>
          <h1 className="font-heading text-3xl font-semibold tracking-wide uppercase">
            Logowanie
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Zaloguj się, aby przejść do panelu DriveSense.
          </p>
        </header>

        {showExpiredAlert && (
          <Alert className="mb-6">
            <AlertTitle>Sesja wygasła. Zaloguj się ponownie.</AlertTitle>
          </Alert>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Konto użytkownika</CardTitle>
            <CardDescription>
              Użyj adresu e-mail i hasła utworzonych przez administratora.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              noValidate
              aria-busy={isSubmitting}
              onSubmit={(event) => {
                void handleSubmit(event)
              }}
              className="flex flex-col gap-5"
            >
              {errors.form && (
                <Alert variant="destructive">
                  <AlertTitle>Nie udało się zalogować</AlertTitle>
                  <AlertDescription>{errors.form}</AlertDescription>
                </Alert>
              )}

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="login-email">E-mail</Label>
                <Input
                  id="login-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  disabled={isSubmitting}
                  aria-invalid={errors.email ? true : undefined}
                  aria-describedby={
                    errors.email ? "login-email-error" : undefined
                  }
                  onChange={(event) => {
                    setEmail(event.target.value)
                    clearFieldError("email")
                  }}
                />
                {errors.email && (
                  <p
                    id="login-email-error"
                    role="alert"
                    className="text-sm text-destructive"
                  >
                    {errors.email}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="login-password">Hasło</Label>
                <Input
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  disabled={isSubmitting}
                  aria-invalid={errors.password ? true : undefined}
                  aria-describedby={
                    errors.password ? "login-password-error" : undefined
                  }
                  onChange={(event) => {
                    setPassword(event.target.value)
                    clearFieldError("password")
                  }}
                />
                {errors.password && (
                  <p
                    id="login-password-error"
                    role="alert"
                    className="text-sm text-destructive"
                  >
                    {errors.password}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
                className="w-full"
              >
                {isSubmitting ? "Logowanie…" : "Zaloguj się"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  )
}
