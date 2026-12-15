import { createContext, useContext } from "react"

import type {
  AuthSessionState,
  LoginResult,
  LogoutResult,
} from "./session-store"

export interface AuthContextValue extends AuthSessionState {
  retry: () => Promise<void>
  login: (email: string, password: string) => Promise<LoginResult>
  logout: () => Promise<LogoutResult>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return value
}
