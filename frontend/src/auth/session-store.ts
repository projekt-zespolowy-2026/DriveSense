import {
  getCurrentUser as getCurrentUserRequest,
  logout as logoutRequest,
  refreshToken as refreshTokenRequest,
} from "@/api/generated"
import type { AccessTokenResponse, User } from "@/api/generated/model"
import { isProblemError } from "@/api/problem"

import { clearAccessToken, setAccessToken } from "./token-store"

export type AuthStatus = "checking" | "authenticated" | "anonymous" | "error"

export type AuthReason = "expired" | "logout"

export interface AuthSessionState {
  status: AuthStatus
  user: User | null
  reason?: AuthReason
  error?: unknown
  logoutError?: unknown
}

export type LogoutResult = { ok: true } | { ok: false; error: unknown }

export interface AuthSessionStoreOptions {
  refreshToken?: () => Promise<AccessTokenResponse>
  getCurrentUser?: () => Promise<User>
  logout?: () => Promise<void>
}

export interface AuthSessionStore {
  getState: () => AuthSessionState
  subscribe: (listener: () => void) => () => void
  bootstrap: () => Promise<void>
  retry: () => Promise<void>
  logout: () => Promise<LogoutResult>
  setQueryCacheClearer: (clearer: (() => void) | null) => void
  reset: () => void
}

const INITIAL_STATE: AuthSessionState = {
  status: "checking",
  user: null,
}

function isUnauthorized(error: unknown): boolean {
  return isProblemError(error) && error.status === 401
}

export function createAuthSessionStore(
  options: AuthSessionStoreOptions = {},
): AuthSessionStore {
  const refreshToken = options.refreshToken ?? refreshTokenRequest
  const getCurrentUser = options.getCurrentUser ?? getCurrentUserRequest
  const logoutRequestFn = options.logout ?? logoutRequest

  let state: AuthSessionState = { ...INITIAL_STATE }
  let inFlight: Promise<void> | null = null
  let epoch = 0
  let queryCacheClearer: (() => void) | null = null
  const listeners = new Set<() => void>()

  function setState(next: AuthSessionState): void {
    state = next
    for (const listener of listeners) {
      listener()
    }
  }

  function clearQueryCache(): void {
    queryCacheClearer?.()
  }

  function enterAnonymous(reason: AuthReason): void {
    clearAccessToken()
    setState({ status: "anonymous", user: null, reason })
    clearQueryCache()
  }

  function handleBootstrapError(error: unknown): void {
    if (isUnauthorized(error)) {
      enterAnonymous("expired")
      return
    }

    clearAccessToken()
    setState({ status: "error", user: null, error })
  }

  async function runBootstrap(attemptEpoch: number): Promise<void> {
    clearAccessToken()

    let tokenResponse: AccessTokenResponse
    try {
      tokenResponse = await refreshToken()
    } catch (error) {
      if (attemptEpoch !== epoch) {
        return
      }
      handleBootstrapError(error)
      return
    }

    if (attemptEpoch !== epoch) {
      return
    }

    setAccessToken(tokenResponse.access_token)

    let user: User
    try {
      user = await getCurrentUser()
    } catch (error) {
      if (attemptEpoch !== epoch) {
        return
      }
      handleBootstrapError(error)
      return
    }

    if (attemptEpoch !== epoch) {
      return
    }

    setState({ status: "authenticated", user })
  }

  function startBootstrap(): Promise<void> {
    const attemptEpoch = epoch
    if (state.status !== "checking") {
      setState({ status: "checking", user: null })
    }

    const promise = runBootstrap(attemptEpoch).finally(() => {
      if (inFlight === promise) {
        inFlight = null
      }
    })
    inFlight = promise
    return promise
  }

  function bootstrap(): Promise<void> {
    if (inFlight) {
      return inFlight
    }
    if (state.status === "authenticated" || state.status === "anonymous") {
      return Promise.resolve()
    }
    return startBootstrap()
  }

  function retry(): Promise<void> {
    if (inFlight) {
      return inFlight
    }
    if (state.status === "authenticated") {
      return Promise.resolve()
    }
    return startBootstrap()
  }

  async function logout(): Promise<LogoutResult> {
    const logoutEpoch = ++epoch
    inFlight = null
    clearAccessToken()
    setState({ status: "anonymous", user: null, reason: "logout" })
    clearQueryCache()

    try {
      await logoutRequestFn()
      return { ok: true }
    } catch (error) {
      if (
        epoch === logoutEpoch &&
        state.status === "anonymous" &&
        state.reason === "logout"
      ) {
        setState({
          status: "anonymous",
          user: null,
          reason: "logout",
          logoutError: error,
        })
      }
      return { ok: false, error }
    }
  }

  function reset(): void {
    epoch += 1
    inFlight = null
    clearAccessToken()
    setState({ ...INITIAL_STATE })
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    bootstrap,
    retry,
    logout,
    setQueryCacheClearer: (clearer) => {
      queryCacheClearer = clearer
    },
    reset,
  }
}

export const authSessionStore = createAuthSessionStore()

export function resetAuthSession(): void {
  authSessionStore.setQueryCacheClearer(null)
  authSessionStore.reset()
}
