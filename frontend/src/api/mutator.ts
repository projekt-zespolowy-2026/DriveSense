import {
  getActiveAuthSessionRecovery,
  type AuthSessionRecoveryHandler,
} from "../auth/session-bridge"
import { getAccessToken } from "../auth/token-store"
import { parseProblem, ProblemError } from "./problem"

// Orval passes the generated error response shape as a generic parameter; apiFetch
// throws ProblemError for every non-2xx response, so generated hooks expose it directly.
export type ErrorType<TError = unknown> = [TError] extends [unknown]
  ? ProblemError
  : ProblemError

export type ApiFetchBody =
  | BodyInit
  | Record<string, unknown>
  | readonly unknown[]
  | null

export type ApiFetchOptions = Omit<RequestInit, "body" | "headers"> & {
  body?: ApiFetchBody
  headers?: HeadersInit
  /** Internal: skip transparent 401 refresh/retry (used by the auth session layer). */
  suppressAuthRecovery?: boolean
}

type RequestInitWithoutBody = Omit<RequestInit, "body" | "headers">

function isBodyInit(body: ApiFetchBody): body is BodyInit {
  return (
    typeof body === "string" ||
    body instanceof Blob ||
    body instanceof FormData ||
    body instanceof URLSearchParams ||
    body instanceof ArrayBuffer ||
    ArrayBuffer.isView(body) ||
    (typeof ReadableStream !== "undefined" && body instanceof ReadableStream)
  )
}

function prepareBody(
  body: ApiFetchBody | undefined,
  headers: Headers,
): BodyInit | undefined {
  if (body === undefined || body === null) {
    return undefined
  }

  if (isBodyInit(body)) {
    return body
  }

  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json")
  }

  return JSON.stringify(body)
}

const PUBLIC_AUTH_PATH = /(?:^|\/)auth\/(?:login|register|refresh|logout)\/?$/

function isPublicAuthRequest(url: string): boolean {
  const pathname = new URL(url, "http://localhost").pathname
  return PUBLIC_AUTH_PATH.test(pathname)
}

async function parseSuccessResponse<T>(response: Response): Promise<T> {
  if (response.status === 204 || response.status === 205) {
    return undefined as T
  }

  const body = await response.text()
  if (!body.trim()) {
    return undefined as T
  }

  const contentType = response.headers.get("content-type")?.toLowerCase() ?? ""
  if (contentType.includes("json")) {
    return JSON.parse(body) as T
  }

  try {
    return JSON.parse(body) as T
  } catch {
    return body as T
  }
}

function performFetch(
  url: string,
  requestInit: RequestInitWithoutBody,
  headers: Headers,
  body: BodyInit | undefined,
): Promise<Response> {
  return globalThis.fetch(url, {
    ...requestInit,
    body,
    headers,
    credentials: "include",
  })
}

interface UnauthorizedRetryContext {
  url: string
  requestInit: RequestInitWithoutBody
  headers: Headers
  body: BodyInit | undefined
  sessionToken: string | null
  requestEpoch: number
  recovery: AuthSessionRecoveryHandler
  originalError: ProblemError
}

async function retryAfterUnauthorized<T>({
  url,
  requestInit,
  headers,
  body,
  sessionToken,
  requestEpoch,
  recovery,
  originalError,
}: UnauthorizedRetryContext): Promise<T> {
  if (recovery.getEpoch() !== requestEpoch) {
    throw originalError
  }

  const newToken = await recovery.recoverFromUnauthorized({
    requestEpoch,
    failedToken: sessionToken,
  })

  if (!newToken) {
    recovery.expireSession(sessionToken)
    throw originalError
  }

  const retryHeaders = new Headers(headers)
  retryHeaders.set("Authorization", `Bearer ${newToken}`)
  const retryResponse = await performFetch(url, requestInit, retryHeaders, body)

  if (!retryResponse.ok) {
    const retryError = new ProblemError(await parseProblem(retryResponse))
    if (retryResponse.status === 401) {
      recovery.expireSession(newToken)
    }
    throw retryError
  }

  return parseSuccessResponse<T>(retryResponse)
}

export async function apiFetch<T>(
  url: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const {
    suppressAuthRecovery = false,
    body: rawBody,
    headers: rawHeaders,
    ...requestInit
  } = options

  const publicAuthRequest = isPublicAuthRequest(url)
  const headers = new Headers(rawHeaders)
  const sessionToken = getAccessToken()
  if (!publicAuthRequest && !headers.has("Authorization") && sessionToken) {
    headers.set("Authorization", `Bearer ${sessionToken}`)
  }
  const body = prepareBody(rawBody, headers)
  const recovery = getActiveAuthSessionRecovery()
  const requestEpoch = recovery?.getEpoch() ?? 0

  const response = await performFetch(url, requestInit, headers, body)

  if (!response.ok) {
    const error = new ProblemError(await parseProblem(response))
    if (
      response.status === 401 &&
      !publicAuthRequest &&
      !suppressAuthRecovery &&
      recovery
    ) {
      return retryAfterUnauthorized<T>({
        url,
        requestInit,
        headers,
        body,
        sessionToken,
        requestEpoch,
        recovery,
        originalError: error,
      })
    }
    throw error
  }

  return parseSuccessResponse<T>(response)
}
