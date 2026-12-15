import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react"

import { AuthContext, type AuthContextValue } from "./auth-context"
import { authSessionStore, type AuthSessionStore } from "./session-store"

export interface AuthProviderProps {
  children: ReactNode
  store?: AuthSessionStore
}

export function AuthProvider({
  children,
  store = authSessionStore,
}: AuthProviderProps) {
  const queryClient = useQueryClient()
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState)

  useEffect(() => {
    store.setQueryCacheClearer(() => {
      queryClient.clear()
    })
    return () => {
      store.setQueryCacheClearer(null)
    }
  }, [queryClient, store])

  useEffect(() => {
    void store.bootstrap()
  }, [store])

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      retry: store.retry,
      login: store.login,
      logout: store.logout,
    }),
    [state, store],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
