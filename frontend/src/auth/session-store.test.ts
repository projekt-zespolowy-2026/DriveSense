import { QueryClient } from "@tanstack/react-query"
import { http, HttpResponse } from "msw"
import { describe, expect, it, vi } from "vitest"

import { isProblemError, ProblemError } from "../api/problem"
import {
  TEST_API_BASE_URL,
  testAccessTokenResponse,
  testUser,
  unauthorizedResponse,
} from "../test/mocks/handlers"
import { server } from "../test/mocks/server"
import { createAuthSessionStore, type AuthStatus } from "./session-store"
import { getAccessToken } from "./token-store"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe("auth session store", () => {
  it("bootstraps a session from the refresh cookie and loads the user", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch")
    let meAuthorization: string | null = null
    server.use(
      http.post(apiUrl("/auth/refresh"), ({ request }) => {
        expect(request.headers.get("Authorization")).toBeNull()
        return HttpResponse.json(testAccessTokenResponse)
      }),
      http.get(apiUrl("/users/me"), ({ request }) => {
        meAuthorization = request.headers.get("Authorization")
        return HttpResponse.json(testUser)
      }),
    )
    const store = createAuthSessionStore()

    await store.bootstrap()

    expect(store.getState()).toEqual({
      status: "authenticated",
      user: testUser,
    })
    expect(getAccessToken()).toBe(testAccessTokenResponse.access_token)
    expect(meAuthorization).toBe(
      `Bearer ${testAccessTokenResponse.access_token}`,
    )

    const [refreshCall, meCall] = fetchSpy.mock.calls
    expect(refreshCall?.[0]).toBe("/api/v1/auth/refresh")
    expect(refreshCall?.[1]).toMatchObject({
      method: "POST",
      credentials: "include",
    })
    expect(new Headers(refreshCall?.[1]?.headers).get("Authorization")).toBeNull()
    expect(meCall?.[0]).toBe("/api/v1/users/me")
    expect(meCall?.[1]).toMatchObject({
      method: "GET",
      credentials: "include",
    })

    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    expect(document.cookie).not.toContain(
      testAccessTokenResponse.access_token,
    )
  })

  it("becomes anonymous silently when refresh returns 401", async () => {
    const store = createAuthSessionStore()

    await expect(store.bootstrap()).resolves.toBeUndefined()

    expect(store.getState()).toEqual({
      status: "anonymous",
      user: null,
      reason: "expired",
    })
    expect(getAccessToken()).toBeNull()
  })

  it("clears the query cache when bootstrap loses the session", async () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(["private"], { secret: true })
    const clear = vi.fn(() => {
      queryClient.clear()
    })
    const store = createAuthSessionStore()
    store.setQueryCacheClearer(clear)

    await store.bootstrap()

    expect(clear).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(["private"])).toBeUndefined()
  })

  it("becomes anonymous and clears the token when /users/me returns 401", async () => {
    server.use(
      http.post(apiUrl("/auth/refresh"), () =>
        HttpResponse.json(testAccessTokenResponse),
      ),
      http.get(apiUrl("/users/me"), () => unauthorizedResponse()),
    )
    const store = createAuthSessionStore()

    await store.bootstrap()

    expect(store.getState()).toEqual({
      status: "anonymous",
      user: null,
      reason: "expired",
    })
    expect(getAccessToken()).toBeNull()
  })

  it("shows a retryable error state on 5xx and retries bootstrap", async () => {
    let refreshCalls = 0
    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        if (refreshCalls === 1) {
          return HttpResponse.json(
            {
              type: "urn:drivesense:problem:internal",
              title: "Internal Server Error",
              status: 500,
              detail: "Try again later.",
            },
            {
              status: 500,
              headers: { "Content-Type": "application/problem+json" },
            },
          )
        }
        return HttpResponse.json(testAccessTokenResponse)
      }),
    )
    const store = createAuthSessionStore()
    const statuses: AuthStatus[] = []
    store.subscribe(() => statuses.push(store.getState().status))

    await store.bootstrap()

    expect(store.getState()).toMatchObject({
      status: "error",
      user: null,
    })
    expect(isProblemError(store.getState().error)).toBe(true)
    expect((store.getState().error as ProblemError).status).toBe(500)
    expect(getAccessToken()).toBeNull()

    await store.retry()

    expect(refreshCalls).toBe(2)
    expect(store.getState()).toEqual({
      status: "authenticated",
      user: testUser,
    })
    expect(statuses).toEqual(["error", "checking", "authenticated"])
  })

  it("shows an error state on a network failure while loading the user", async () => {
    server.use(
      http.post(apiUrl("/auth/refresh"), () =>
        HttpResponse.json(testAccessTokenResponse),
      ),
      http.get(apiUrl("/users/me"), () => HttpResponse.error()),
    )
    const store = createAuthSessionStore()

    await store.bootstrap()

    expect(store.getState().status).toBe("error")
    expect(isProblemError(store.getState().error)).toBe(false)
    expect(getAccessToken()).toBeNull()
  })

  it("shares one in-flight bootstrap and is idempotent once settled", async () => {
    let refreshCalls = 0
    const gate = deferred<Response>()
    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return gate.promise
      }),
    )
    const store = createAuthSessionStore()

    const first = store.bootstrap()
    const second = store.bootstrap()

    await vi.waitFor(() => expect(refreshCalls).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(refreshCalls).toBe(1)

    gate.resolve(HttpResponse.json(testAccessTokenResponse))
    await Promise.all([first, second])
    expect(store.getState()).toEqual({
      status: "authenticated",
      user: testUser,
    })

    await store.bootstrap()
    expect(refreshCalls).toBe(1)
  })

  it("logs out through the API and clears token, user, and query cache", async () => {
    server.use(
      http.post(apiUrl("/auth/refresh"), () =>
        HttpResponse.json(testAccessTokenResponse),
      ),
    )
    const store = createAuthSessionStore()
    await store.bootstrap()
    const queryClient = new QueryClient()
    queryClient.setQueryData(["private"], { secret: true })
    const clear = vi.fn(() => {
      queryClient.clear()
    })
    store.setQueryCacheClearer(clear)
    const fetchSpy = vi.spyOn(globalThis, "fetch")

    const result = await store.logout()

    expect(result).toEqual({ ok: true })
    expect(store.getState()).toEqual({
      status: "anonymous",
      user: null,
      reason: "logout",
    })
    expect(getAccessToken()).toBeNull()
    expect(clear).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(["private"])).toBeUndefined()
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, init] = fetchSpy.mock.calls[0] ?? []
    expect(url).toBe("/api/v1/auth/logout")
    expect(init).toMatchObject({ method: "POST", credentials: "include" })
    expect(new Headers(init?.headers).get("Authorization")).toBeNull()
  })

  it("clears the local session even when the logout API fails", async () => {
    server.use(
      http.post(apiUrl("/auth/refresh"), () =>
        HttpResponse.json(testAccessTokenResponse),
      ),
      http.post(apiUrl("/auth/logout"), () =>
        HttpResponse.json(
          {
            type: "urn:drivesense:problem:internal",
            title: "Internal Server Error",
            status: 500,
          },
          {
            status: 500,
            headers: { "Content-Type": "application/problem+json" },
          },
        ),
      ),
    )
    const store = createAuthSessionStore()
    await store.bootstrap()
    const clear = vi.fn()
    store.setQueryCacheClearer(clear)

    const result = await store.logout()

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(isProblemError(result.error)).toBe(true)
      expect((result.error as ProblemError).status).toBe(500)
    }
    expect(store.getState()).toMatchObject({
      status: "anonymous",
      user: null,
      reason: "logout",
    })
    expect(store.getState().logoutError).toBeDefined()
    expect(getAccessToken()).toBeNull()
    expect(clear).toHaveBeenCalledTimes(1)
  })

  it("ignores a refresh response that resolves after logout", async () => {
    let refreshCalls = 0
    let meCalls = 0
    const gate = deferred<Response>()
    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return gate.promise
      }),
      http.get(apiUrl("/users/me"), () => {
        meCalls += 1
        return HttpResponse.json(testUser)
      }),
    )
    const store = createAuthSessionStore()
    const bootstrapPromise = store.bootstrap()
    await vi.waitFor(() => expect(refreshCalls).toBe(1))

    await expect(store.logout()).resolves.toEqual({ ok: true })
    gate.resolve(HttpResponse.json(testAccessTokenResponse))
    await bootstrapPromise

    expect(store.getState()).toEqual({
      status: "anonymous",
      user: null,
      reason: "logout",
    })
    expect(getAccessToken()).toBeNull()
    expect(meCalls).toBe(0)
  })

  it("ignores a /users/me response that resolves after logout", async () => {
    let meCalls = 0
    const gate = deferred<Response>()
    server.use(
      http.post(apiUrl("/auth/refresh"), () =>
        HttpResponse.json(testAccessTokenResponse),
      ),
      http.get(apiUrl("/users/me"), () => {
        meCalls += 1
        return gate.promise
      }),
    )
    const store = createAuthSessionStore()
    const bootstrapPromise = store.bootstrap()
    await vi.waitFor(() => expect(meCalls).toBe(1))
    expect(getAccessToken()).toBe(testAccessTokenResponse.access_token)

    await expect(store.logout()).resolves.toEqual({ ok: true })
    expect(getAccessToken()).toBeNull()
    gate.resolve(HttpResponse.json(testUser))
    await bootstrapPromise

    expect(store.getState()).toEqual({
      status: "anonymous",
      user: null,
      reason: "logout",
    })
    expect(getAccessToken()).toBeNull()
  })
})
