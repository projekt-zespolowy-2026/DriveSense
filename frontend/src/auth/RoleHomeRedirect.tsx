import { Navigate } from "react-router"

import { useAuth } from "./auth-context"
import { getRoleHomePath } from "./role-home"
import { SessionChecking, SessionError } from "./SessionStatus"

export function RoleHomeRedirect() {
  const { status, user, retry } = useAuth()

  if (status === "checking") {
    return <SessionChecking />
  }

  if (status === "error") {
    return <SessionError onRetry={retry} />
  }

  if (status === "anonymous" || !user) {
    return <Navigate to="/login" replace />
  }

  return <Navigate to={getRoleHomePath(user.role)} replace />
}
