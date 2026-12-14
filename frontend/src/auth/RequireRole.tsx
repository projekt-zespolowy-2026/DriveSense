import type { ReactNode } from "react"
import { Navigate, Outlet, useLocation } from "react-router"

import type { UserRole } from "@/api/generated/model"

import { useAuth } from "./auth-context"
import { getRoleHomePath } from "./role-home"
import { getLoginRedirectPath } from "./return-to"
import { SessionChecking, SessionError } from "./SessionStatus"

export interface RequireRoleProps {
  role: UserRole
  children?: ReactNode
}

export function RequireRole({ role, children }: RequireRoleProps) {
  const { status, user, reason, retry } = useAuth()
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

  if (!user) {
    return (
      <Navigate
        to={getLoginRedirectPath(
          `${location.pathname}${location.search}${location.hash}`,
        )}
        replace
      />
    )
  }

  if (user.role !== role) {
    return <Navigate to={getRoleHomePath(user.role)} replace />
  }

  return <>{children ?? <Outlet />}</>
}
