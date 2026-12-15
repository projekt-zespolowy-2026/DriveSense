import type { ReactNode } from "react"
import { Navigate, Outlet, useLocation } from "react-router"

import { useAuth } from "./auth-context"
import { getReturnToFromSearch, resolvePostLoginPath } from "./return-to"
import { SessionChecking } from "./SessionStatus"

export interface RedirectIfAuthenticatedProps {
  children?: ReactNode
}

export function RedirectIfAuthenticated({
  children,
}: RedirectIfAuthenticatedProps) {
  const { status, user } = useAuth()
  const location = useLocation()

  if (status === "checking") {
    return <SessionChecking />
  }

  if (status === "authenticated" && user) {
    const returnTo = getReturnToFromSearch(location.search)
    return (
      <Navigate to={resolvePostLoginPath(user.role, returnTo)} replace />
    )
  }

  return <>{children ?? <Outlet />}</>
}
