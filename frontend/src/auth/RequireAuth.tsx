import type { ReactNode } from "react"
import { Navigate, Outlet, useLocation } from "react-router"

import { useAuth } from "./auth-context"
import { getLoginRedirectPath } from "./return-to"
import { SessionChecking, SessionError } from "./SessionStatus"

export interface RequireAuthProps {
  children?: ReactNode
}

export function RequireAuth({ children }: RequireAuthProps) {
  const { status, reason, retry } = useAuth()
  const location = useLocation()

  if (status === "checking") {
    return <SessionChecking />
  }

  if (status === "error") {
    return <SessionError onRetry={retry} />
  }

  if (status === "anonymous") {
    return (
      <Navigate
        to={getLoginRedirectPath(
          `${location.pathname}${location.search}${location.hash}`,
          reason,
        )}
        replace
      />
    )
  }

  return <>{children ?? <Outlet />}</>
}
