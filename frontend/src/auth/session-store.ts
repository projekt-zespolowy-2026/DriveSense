import {
  getCurrentUser as getCurrentUserRequest,
  login as loginRequest,
  logout as logoutRequest,
  refreshToken as refreshTokenRequest,
} from "@/api/generated"
import type {
  AccessTokenResponse,
  LoginRequest,
  User,
} from "@/api/generated/model"
import type { ApiFetchOptions } from "@/api/mutator"
import { isProblemError, ProblemError } from "@/api/problem"

import {
  setActiveAuthSessionRecovery,
  type AuthSessionRecoveryHandler,
  type UnauthorizedRecoveryContext,
} from "./session-bridge"
import {
  clearAccessToken,
  getAccessToken,
  setAccessToken,
} from "./token-store"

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

export type LoginResult =
  | { ok: true; user: User }
  | { ok: false; error: unknown }

export interface AuthSessionStoreOptions {
  refreshToken?: () => Promise<AccessTokenResponse>
  login?: (request: LoginRequest) => Promise<AccessTokenResponse>
  getCurrentUser?: (options?: ApiFetchOptions) => Promise<User>
  logout?: () => Promise<void>
}

export interface AuthSessionStore {
  getState: () => AuthSessionState
  subscribe: (listener: () => void) => () => void
  bootstrap: () => Promise<void>
  retry: () => Promise<void>
  login: (email: string, password: string) => Promise<LoginResult>
  logout: () => Promise<LogoutResult>
  setQueryCacheClearer: (clearer: (() => void) | null) => void
  reset: () => void
}

const INITIAL_STATE: AuthSessionState = {
  status: "checking",
  user: null,
}

type RefreshOutcome =
  | { kind: "success"; token: string; user: User }
  | { kind: "user-unauthorized"; token: string; error: unknown }
  | { kind: "user-transient"; token: string; error: unknown }
  | { kind: "refresh-failed"; error: unknown }
  | { kind: "stale" }

function isUnauthorized(error: unknown): boolean {
  return isProblemError(error) && error.status === 401
}

function createSessionExpiredError(): ProblemError {
  return new ProblemError({
    type: "urn:drivesense:problem:unauthorized",
    title: "Unauthorized",
    status: 401,
    detail: "Session has expired.",
  })
}

function asRecoveryError(error: unknown): ProblemError {
  return isProblemError(error) ? error : createSessionExpiredError()
}

const storeRecoveryHandlers = new WeakMap<
  AuthSessionStore,
  AuthSessionRecoveryHandler
>()

export function createAuthSessionStore(
  options: AuthSessionStoreOptions = {},
): AuthSessionStore {
  const refreshToken = options.refreshToken ?? refreshTokenRequest
  const loginRequestFn = options.login ?? loginRequest
  const getCurrentUser = options.getCurrentUser ?? getCurrentUserRequest
  const logoutRequestFn = options.logout ?? logoutRequest

  let state: AuthSessionState = { ...INITIAL_STATE }
  let inFlight: Promise<void> | null = null
  let refreshInFlight: {
    epoch: number
    promise: Promise<RefreshOutcome>
  } | null = null
  let recoveryInFlight: { epoch: number; promise: Promise<string> } | null =
    null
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

  function becomeAnonymous(reason?: AuthReason): void {
    epoch += 1
    inFlight = null
    refreshInFlight = null
    recoveryInFlight = null
    clearAccessToken()
    setState(
      reason === undefined
        ? { status: "anonymous", user: null }
        : { status: "anonymous", user: null, reason },
    )
    clearQueryCache()
  }

  function expireSession(failedToken?: string | null): void {
    if (failedToken !== undefined && getAccessToken() !== failedToken) {
      return
    }
    if (
      state.status === "anonymous" &&
      state.reason === "expired" &&
      getAccessToken() === null
    ) {
      return
    }

    becomeAnonymous("expired")
  }

  function handleBootstrapError(error: unknown): void {
    if (isUnauthorized(error)) {
      becomeAnonymous()
      return
    }

    clearAccessToken()
    setState({ status: "error", user: null, error })
  }

  async function executeRefresh(
    attemptEpoch: number,
  ): Promise<RefreshOutcome> {
    let tokenResponse: AccessTokenResponse
    try {
      tokenResponse = await refreshToken()
    } catch (error) {
      if (attemptEpoch !== epoch) {
        return { kind: "stale" }
      }
      return { kind: "refresh-failed", error }
    }

    if (attemptEpoch !== epoch) {
      return { kind: "stale" }
    }

    const token = tokenResponse.access_token
    setAccessToken(token)

    let user: User
    try {
      user = await getCurrentUser({ suppressAuthRecovery: true })
    } catch (error) {
      if (attemptEpoch !== epoch) {
        return { kind: "stale" }
      }
      if (isUnauthorized(error)) {
        if (getAccessToken() === token) {
          clearAccessToken()
        }
        return { kind: "user-unauthorized", token, error }
      }
      return { kind: "user-transient", token, error }
    }

    if (attemptEpoch !== epoch) {
      return { kind: "stale" }
    }

    return { kind: "success", token, user }
  }

  function runRefresh(attemptEpoch: number): Promise<RefreshOutcome> {
    if (refreshInFlight && refreshInFlight.epoch === attemptEpoch) {
      return refreshInFlight.promise
    }

    const tracked = executeRefresh(attemptEpoch).finally(() => {
      if (refreshInFlight?.epoch === attemptEpoch) {
        refreshInFlight = null
      }
    })
    refreshInFlight = { epoch: attemptEpoch, promise: tracked }
    return tracked
  }

  async function runBootstrap(attemptEpoch: number): Promise<void> {
    clearAccessToken()

    const outcome = await runRefresh(attemptEpoch)
    if (attemptEpoch !== epoch || outcome.kind === "stale") {
      return
    }

    switch (outcome.kind) {
      case "refresh-failed":
        handleBootstrapError(outcome.error)
        return
      case "user-unauthorized":
        expireSession()
        return
      case "user-transient":
        handleBootstrapError(outcome.error)
        return
      case "success":
        setState({ status: "authenticated", user: outcome.user })
        return
    }
  }

  async function runRecovery(attemptEpoch: number): Promise<string> {
    const outcome = await runRefresh(attemptEpoch)
    if (attemptEpoch !== epoch || outcome.kind === "stale") {
      throw createSessionExpiredError()
    }

    switch (outcome.kind) {
      case "success":
        setState({ status: "authenticated", user: outcome.user })
        return outcome.token
      case "user-unauthorized":
        expireSession()
        throw asRecoveryError(outcome.error)
      case "user-transient":
        if (state.status !== "authenticated" && state.user) {
          setState({ status: "authenticated", user: state.user })
        }
        return outcome.token
      case "refresh-failed":
        expireSession()
        throw asRecoveryError(outcome.error)
    }
  }

  function recoverFromUnauthorized(
    context: UnauthorizedRecoveryContext,
  ): Promise<string> {
    const { requestEpoch, failedToken } = context

    if (requestEpoch !== epoch) {
      return Promise.reject(createSessionExpiredError())
    }
    if (state.status === "anonymous" || state.status === "error") {
      return Promise.reject(createSessionExpiredError())
    }
    if (recoveryInFlight && recoveryInFlight.epoch === epoch) {
      return recoveryInFlight.promise
    }

    const currentToken = getAccessToken()
    if (
      currentToken !== null &&
      currentToken !== failedToken &&
      !refreshInFlight
    ) {
      return Promise.resolve(currentToken)
    }

    const attemptEpoch = epoch
    const tracked = runRecovery(attemptEpoch).finally(() => {
      if (recoveryInFlight?.epoch === attemptEpoch) {
        recoveryInFlight = null
      }
    })
    recoveryInFlight = { epoch: attemptEpoch, promise: tracked }
    return tracked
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

  async function login(email: string, password: string): Promise<LoginResult> {
    const loginEpoch = ++epoch
    inFlight = null
    refreshInFlight = null
    recoveryInFlight = null
    clearAccessToken()
    setState({ status: "anonymous", user: null })

    let tokenResponse: AccessTokenResponse
    try {
      tokenResponse = await loginRequestFn({
        email: email.trim(),
        password,
      })
    } catch (error) {
      if (loginEpoch !== epoch) {
        return { ok: false, error: new Error("Login was superseded") }
      }
      clearAccessToken()
      setState({ status: "anonymous", user: null })
      return { ok: false, error }
    }

    if (loginEpoch !== epoch) {
      return { ok: false, error: new Error("Login was superseded") }
    }

    const accessToken = tokenResponse.access_token
    setAccessToken(accessToken)

    let user: User
    try {
      user = await getCurrentUser({ suppressAuthRecovery: true })
    } catch (error) {
      if (loginEpoch === epoch) {
        if (getAccessToken() === accessToken) {
          clearAccessToken()
        }
        setState({ status: "anonymous", user: null })
      } else if (getAccessToken() === accessToken) {
        clearAccessToken()
      }
      return {
        ok: false,
        error:
          loginEpoch === epoch ? error : new Error("Login was superseded"),
      }
    }

    if (loginEpoch !== epoch) {
      if (getAccessToken() === accessToken) {
        clearAccessToken()
      }
      return { ok: false, error: new Error("Login was superseded") }
    }

    setState({ status: "authenticated", user })
    return { ok: true, user }
  }

  async function logout(): Promise<LogoutResult> {
    const logoutEpoch = ++epoch
    inFlight = null
    refreshInFlight = null
    recoveryInFlight = null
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
    refreshInFlight = null
    recoveryInFlight = null
    clearAccessToken()
    setState({ ...INITIAL_STATE })
  }

  const store: AuthSessionStore = {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    bootstrap,
    retry,
    login,
    logout,
    setQueryCacheClearer: (clearer) => {
      queryCacheClearer = clearer
    },
    reset,
  }

  const recoveryHandler: AuthSessionRecoveryHandler = {
    getEpoch: () => epoch,
    recoverFromUnauthorized,
    expireSession: (failedToken) => {
      expireSession(failedToken)
    },
  }
  storeRecoveryHandlers.set(store, recoveryHandler)
  setActiveAuthSessionRecovery(recoveryHandler)

  return store
}

export const authSessionStore = createAuthSessionStore()

export function resetAuthSession(): void {
  authSessionStore.setQueryCacheClearer(null)
  authSessionStore.reset()
  setActiveAuthSessionRecovery(
    storeRecoveryHandlers.get(authSessionStore) ?? null,
  )
}
