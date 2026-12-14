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
}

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

export async function apiFetch<T>(
  url: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const headers = new Headers(options.headers)
  if (!isPublicAuthRequest(url) && !headers.has("Authorization")) {
    const accessToken = getAccessToken()
    if (accessToken) {
      headers.set("Authorization", `Bearer ${accessToken}`)
    }
  }
  const body = prepareBody(options.body, headers)

  const response = await globalThis.fetch(url, {
    ...options,
    body,
    headers,
    credentials: "include",
  })

  if (!response.ok) {
    throw new ProblemError(await parseProblem(response))
  }

  return parseSuccessResponse<T>(response)
}
