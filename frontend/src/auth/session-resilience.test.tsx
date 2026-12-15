import { QueryClient } from "@tanstack/react-query"
import { http, HttpResponse } from "msw"
import { describe, expect, it, vi } from "vitest"

import {
  createUser,
  getUser,
  listUsers,
  login,
  logout,
  refreshToken,
  register,
} from "../api/generated"
import type { AccessTokenResponse } from "../api/generated/model"
import { apiFetch } from "../api/mutator"
import { isProblemError, ProblemError } from "../api/problem"
import {
  TEST_API_BASE_URL,
  problemResponse,
  testAccessTokenResponse,
  testAdminUser,
  testMechanicUser,
  testUser,
  unauthorizedResponse,
} from "../test/mocks/handlers"
import { server } from "../test/mocks/server"
import { renderWithProviders } from "../test/render"
import { createAuthSessionStore } from "./session-store"
import { getAccessToken, setAccessToken } from "./token-store"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

const OLD_TOKEN = testAccessTokenResponse.access_token
const NEW_TOKEN = "refreshed-access-token"
const refreshedAccessTokenResponse: AccessTokenResponse = {
  ...testAccessTokenResponse,
  access_token: NEW_TOKEN,
}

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

async function captureError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error("Expected the request to fail")
}

function authHeader(request: Request): string | null {
  return request.headers.get("Authorization")
}

function seedQueryCache() {
  const queryClient = new QueryClient()
  queryClient.setQueryData(["private"], { secret: true })
  const clear = vi.fn(() => {
    queryClient.clear()
  })
  return { queryClient, clear }
}

describe("session refresh resilience", () => {
  it("shares one refresh across concurrent 401 responses and retries each request once", async () => {
    const refreshGate = deferred<Response>()
    let refreshCalls = 0
    let meCalls = 0
    let protectedCalls = 0

    server.use(
      http.post(apiUrl("/auth/refresh"), ({ request }) => {
        refreshCalls += 1
        expect(authHeader(request)).toBeNull()
        return refreshGate.promise
      }),
      http.get(apiUrl("/users/me"), ({ request }) => {
        meCalls += 1
        if (authHeader(request) === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json(testUser)
        }
        return unauthorizedResponse()
      }),
      http.get(apiUrl("/users/17"), ({ request }) => {
        protectedCalls += 1
        if (authHeader(request) === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json(testUser)
        }
        return unauthorizedResponse()
      }),
      http.get(apiUrl("/users"), ({ request }) => {
        protectedCalls += 1
        if (authHeader(request) === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json({
            items: [testUser],
            total: 1,
            limit: 50,
            offset: 0,
          })
        }
        return unauthorizedResponse()
      }),
    )

    setAccessToken(OLD_TOKEN)
    const store = createAuthSessionStore()

    const first = getUser(17)
    const second = listUsers()

    await vi.waitFor(() => expect(protectedCalls).toBe(2))
    await vi.waitFor(() => expect(refreshCalls).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(refreshCalls).toBe(1)

    refreshGate.resolve(HttpResponse.json(refreshedAccessTokenResponse))

    await expect(Promise.all([first, second])).resolves.toEqual([
      testUser,
      { items: [testUser], total: 1, limit: 50, offset: 0 },
    ])
    expect(refreshCalls).toBe(1)
    expect(meCalls).toBe(1)
    expect(protectedCalls).toBe(4)
    expect(store.getState()).toEqual({
      status: "authenticated",
      user: testUser,
    })
    expect(getAccessToken()).toBe(NEW_TOKEN)
  })

  it("retries a generated mutation with its original JSON body and headers", async () => {
    const requests: Array<{
      authorization: string | null
      contentType: string | null
      body: unknown
    }> = []

    server.use(
      http.post(apiUrl("/auth/refresh"), () =>
        HttpResponse.json(refreshedAccessTokenResponse),
      ),
      http.get(apiUrl("/users/me"), ({ request }) =>
        authHeader(request) === `Bearer ${NEW_TOKEN}`
          ? HttpResponse.json(testAdminUser)
          : unauthorizedResponse(),
      ),
      http.post(apiUrl("/users"), async ({ request }) => {
        requests.push({
          authorization: authHeader(request),
          contentType: request.headers.get("Content-Type"),
          body: await request.json(),
        })
        if (authHeader(request) !== `Bearer ${NEW_TOKEN}`) {
          return unauthorizedResponse()
        }
        return HttpResponse.json(testUser, { status: 201 })
      }),
    )

    setAccessToken(OLD_TOKEN)
    const store = createAuthSessionStore()
    const createRequest = {
      email: "new.driver@example.com",
      password: "correct-horse-battery",
      role: "driver" as const,
    }

    await expect(createUser(createRequest)).resolves.toEqual(testUser)

    expect(requests).toHaveLength(2)
    expect(requests[0]).toMatchObject({
      authorization: `Bearer ${OLD_TOKEN}`,
      body: createRequest,
    })
    expect(requests[1]).toEqual({
      authorization: `Bearer ${NEW_TOKEN}`,
      contentType: "application/json",
      body: createRequest,
    })
    expect(requests[0]?.contentType).toContain("application/json")
    expect(store.getState()).toEqual({
      status: "authenticated",
      user: testAdminUser,
    })
    expect(getAccessToken()).toBe(NEW_TOKEN)
  })

  it("retries a direct apiFetch object JSON body intact after refresh", async () => {
    const bodies: unknown[] = []

    server.use(
      http.post(apiUrl("/auth/refresh"), () =>
        HttpResponse.json(refreshedAccessTokenResponse),
      ),
      http.get(apiUrl("/users/me"), () => HttpResponse.json(testUser)),
      http.post(apiUrl("/echo"), async ({ request }) => {
        bodies.push(await request.text())
        if (authHeader(request) !== `Bearer ${NEW_TOKEN}`) {
          return unauthorizedResponse()
        }
        return HttpResponse.json(testUser)
      }),
    )

    setAccessToken(OLD_TOKEN)
    createAuthSessionStore()

    await expect(
      apiFetch("/api/v1/echo", {
        method: "POST",
        body: { email: testUser.email, nested: { ok: true } },
      }),
    ).resolves.toEqual(testUser)

    expect(bodies).toEqual([
      JSON.stringify({ email: testUser.email, nested: { ok: true } }),
      JSON.stringify({ email: testUser.email, nested: { ok: true } }),
    ])
  })

  it("refetches /users/me after refresh and persists the updated user role", async () => {
    let refreshCalls = 0
    let meCalls = 0

    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return HttpResponse.json(
          refreshCalls === 1
            ? testAccessTokenResponse
            : refreshedAccessTokenResponse,
        )
      }),
      http.get(apiUrl("/users/me"), ({ request }) => {
        meCalls += 1
        if (authHeader(request) === `Bearer ${OLD_TOKEN}`) {
          return HttpResponse.json(testUser)
        }
        if (authHeader(request) === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json(testMechanicUser)
        }
        return unauthorizedResponse()
      }),
      http.get(apiUrl("/users/17"), ({ request }) => {
        if (authHeader(request) === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json(testUser)
        }
        return unauthorizedResponse()
      }),
    )

    const store = createAuthSessionStore()
    await store.bootstrap()
    expect(store.getState()).toEqual({
      status: "authenticated",
      user: testUser,
    })

    await expect(getUser(17)).resolves.toEqual(testUser)

    expect(refreshCalls).toBe(2)
    expect(meCalls).toBe(2)
    expect(store.getState()).toEqual({
      status: "authenticated",
      user: testMechanicUser,
    })
    expect(getAccessToken()).toBe(NEW_TOKEN)
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    expect(document.cookie).not.toContain(NEW_TOKEN)
  })

  it("expires the session when /users/me returns 401 after refresh", async () => {
    let refreshCalls = 0
    let meCalls = 0
    let protectedCalls = 0

    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return HttpResponse.json(
          refreshCalls === 1
            ? testAccessTokenResponse
            : refreshedAccessTokenResponse,
        )
      }),
      http.get(apiUrl("/users/me"), ({ request }) => {
        meCalls += 1
        if (authHeader(request) === `Bearer ${OLD_TOKEN}`) {
          return HttpResponse.json(testUser)
        }
        return unauthorizedResponse()
      }),
      http.get(apiUrl("/users/17"), ({ request }) => {
        protectedCalls += 1
        if (authHeader(request) === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json(testUser)
        }
        return unauthorizedResponse()
      }),
    )

    const store = createAuthSessionStore()
    await store.bootstrap()
    const { queryClient, clear } = seedQueryCache()
    store.setQueryCacheClearer(clear)

    const error = await captureError(getUser(17))

    expect(isProblemError(error)).toBe(true)
    expect((error as ProblemError).status).toBe(401)
    expect(refreshCalls).toBe(2)
    expect(meCalls).toBe(2)
    expect(protectedCalls).toBe(1)
    expect(store.getState()).toEqual({
      status: "anonymous",
      user: null,
      reason: "expired",
    })
    expect(getAccessToken()).toBeNull()
    expect(clear).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(["private"])).toBeUndefined()
  })

  it.each([
    [
      "5xx",
      () =>
        problemResponse(
          500,
          "Internal Server Error",
          "urn:drivesense:problem:internal",
        ),
    ],
    ["network error", () => HttpResponse.error()],
  ])(
    "keeps the new token and previous user when /users/me fails transiently (%s)",
    async (_label, makeTransientResponse) => {
      let refreshCalls = 0
      let meCalls = 0
      let protectedCalls = 0

      server.use(
        http.post(apiUrl("/auth/refresh"), () => {
          refreshCalls += 1
          return HttpResponse.json(
            refreshCalls === 1
              ? testAccessTokenResponse
              : refreshedAccessTokenResponse,
          )
        }),
        http.get(apiUrl("/users/me"), ({ request }) => {
          meCalls += 1
          if (authHeader(request) === `Bearer ${OLD_TOKEN}`) {
            return HttpResponse.json(testUser)
          }
          if (authHeader(request) === `Bearer ${NEW_TOKEN}`) {
            return makeTransientResponse()
          }
          return unauthorizedResponse()
        }),
        http.get(apiUrl("/users/17"), ({ request }) => {
          protectedCalls += 1
          if (authHeader(request) === `Bearer ${NEW_TOKEN}`) {
            return HttpResponse.json(testMechanicUser)
          }
          return unauthorizedResponse()
        }),
      )

      const store = createAuthSessionStore()
      await store.bootstrap()
      const { queryClient, clear } = seedQueryCache()
      store.setQueryCacheClearer(clear)

      await expect(getUser(17)).resolves.toEqual(testMechanicUser)

      expect(refreshCalls).toBe(2)
      expect(meCalls).toBe(2)
      expect(protectedCalls).toBe(2)
      expect(store.getState()).toEqual({
        status: "authenticated",
        user: testUser,
      })
      expect(getAccessToken()).toBe(NEW_TOKEN)
      expect(clear).not.toHaveBeenCalled()
      expect(queryClient.getQueryData(["private"])).toEqual({ secret: true })
    },
  )

  it("expires the session and rejects all waiters when refresh fails", async () => {
    const refreshGate = deferred<Response>()
    let refreshCalls = 0
    let meCalls = 0
    let protectedCalls = 0

    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        if (refreshCalls === 1) {
          return HttpResponse.json(testAccessTokenResponse)
        }
        return refreshGate.promise
      }),
      http.get(apiUrl("/users/me"), ({ request }) => {
        meCalls += 1
        if (authHeader(request) === `Bearer ${OLD_TOKEN}`) {
          return HttpResponse.json(testUser)
        }
        return unauthorizedResponse()
      }),
      http.get(apiUrl("/users/17"), ({ request }) => {
        protectedCalls += 1
        if (authHeader(request) === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json(testUser)
        }
        return unauthorizedResponse()
      }),
      http.get(apiUrl("/users"), ({ request }) => {
        protectedCalls += 1
        if (authHeader(request) === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json({
            items: [testUser],
            total: 1,
            limit: 50,
            offset: 0,
          })
        }
        return unauthorizedResponse()
      }),
    )

    const store = createAuthSessionStore()
    await store.bootstrap()
    const { queryClient, clear } = seedQueryCache()
    store.setQueryCacheClearer(clear)

    const resultsPromise = Promise.allSettled([getUser(17), listUsers()])
    await vi.waitFor(() => expect(protectedCalls).toBe(2))
    await vi.waitFor(() => expect(refreshCalls).toBe(2))
    await new Promise((resolve) => setTimeout(resolve, 0))

    refreshGate.resolve(unauthorizedResponse())
    const results = await resultsPromise

    expect(refreshCalls).toBe(2)
    expect(meCalls).toBe(1)
    expect(protectedCalls).toBe(2)
    for (const result of results) {
      expect(result.status).toBe("rejected")
      if (result.status === "rejected") {
        expect(isProblemError(result.reason)).toBe(true)
        expect((result.reason as ProblemError).status).toBe(401)
      }
    }
    expect(store.getState()).toEqual({
      status: "anonymous",
      user: null,
      reason: "expired",
    })
    expect(getAccessToken()).toBeNull()
    expect(clear).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(["private"])).toBeUndefined()
  })

  it("expires the session with a typed ProblemError when refresh fails at network level", async () => {
    let refreshCalls = 0
    let meCalls = 0

    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        if (refreshCalls === 1) {
          return HttpResponse.json(testAccessTokenResponse)
        }
        return HttpResponse.error()
      }),
      http.get(apiUrl("/users/me"), () => {
        meCalls += 1
        return HttpResponse.json(testUser)
      }),
      http.get(apiUrl("/users/17"), () => unauthorizedResponse()),
    )

    const store = createAuthSessionStore()
    await store.bootstrap()

    const error = await captureError(getUser(17))

    expect(isProblemError(error)).toBe(true)
    expect((error as ProblemError).status).toBe(401)
    expect(refreshCalls).toBe(2)
    expect(meCalls).toBe(1)
    expect(store.getState()).toEqual({
      status: "anonymous",
      user: null,
      reason: "expired",
    })
    expect(getAccessToken()).toBeNull()
  })

  it("expires the session when the retried request still returns 401 without looping", async () => {
    let refreshCalls = 0
    let meCalls = 0
    let protectedCalls = 0

    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return HttpResponse.json(
          refreshCalls === 1
            ? testAccessTokenResponse
            : refreshedAccessTokenResponse,
        )
      }),
      http.get(apiUrl("/users/me"), ({ request }) => {
        meCalls += 1
        if (authHeader(request) === `Bearer ${OLD_TOKEN}`) {
          return HttpResponse.json(testUser)
        }
        if (authHeader(request) === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json(testAdminUser)
        }
        return unauthorizedResponse()
      }),
      http.get(apiUrl("/users/17"), () => {
        protectedCalls += 1
        return unauthorizedResponse()
      }),
    )

    const store = createAuthSessionStore()
    await store.bootstrap()
    const { queryClient, clear } = seedQueryCache()
    store.setQueryCacheClearer(clear)

    const error = await captureError(getUser(17))

    expect(isProblemError(error)).toBe(true)
    expect((error as ProblemError).status).toBe(401)
    expect(protectedCalls).toBe(2)
    expect(refreshCalls).toBe(2)
    expect(meCalls).toBe(2)
    expect(store.getState()).toEqual({
      status: "anonymous",
      user: null,
      reason: "expired",
    })
    expect(getAccessToken()).toBeNull()
    expect(clear).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(["private"])).toBeUndefined()
  })

  it("does not refresh or clear the session on 403", async () => {
    let refreshCalls = 0
    let protectedCalls = 0

    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return HttpResponse.json(testAccessTokenResponse)
      }),
      http.get(apiUrl("/users/me"), () => HttpResponse.json(testUser)),
      http.get(apiUrl("/users/17"), () => {
        protectedCalls += 1
        return problemResponse(
          403,
          "Forbidden",
          "urn:drivesense:problem:forbidden",
        )
      }),
    )

    const store = createAuthSessionStore()
    await store.bootstrap()
    const { queryClient, clear } = seedQueryCache()
    store.setQueryCacheClearer(clear)

    const error = await captureError(getUser(17))

    expect(isProblemError(error)).toBe(true)
    expect((error as ProblemError).status).toBe(403)
    expect(refreshCalls).toBe(1)
    expect(protectedCalls).toBe(1)
    expect(store.getState()).toEqual({
      status: "authenticated",
      user: testUser,
    })
    expect(getAccessToken()).toBe(OLD_TOKEN)
    expect(clear).not.toHaveBeenCalled()
    expect(queryClient.getQueryData(["private"])).toEqual({ secret: true })
  })

  it("never attaches Bearer or triggers refresh for public auth endpoints returning 401", async () => {
    const calls = { login: 0, register: 0, refresh: 0, logout: 0 }
    let meCalls = 0

    server.use(
      http.post(apiUrl("/auth/login"), ({ request }) => {
        calls.login += 1
        expect(authHeader(request)).toBeNull()
        return unauthorizedResponse()
      }),
      http.post(apiUrl("/auth/register"), ({ request }) => {
        calls.register += 1
        expect(authHeader(request)).toBeNull()
        return unauthorizedResponse()
      }),
      http.post(apiUrl("/auth/refresh"), ({ request }) => {
        calls.refresh += 1
        expect(authHeader(request)).toBeNull()
        return unauthorizedResponse()
      }),
      http.post(apiUrl("/auth/logout"), ({ request }) => {
        calls.logout += 1
        expect(authHeader(request)).toBeNull()
        return unauthorizedResponse()
      }),
      http.get(apiUrl("/users/me"), () => {
        meCalls += 1
        return HttpResponse.json(testUser)
      }),
    )

    setAccessToken(OLD_TOKEN)

    const errors = [
      await captureError(
        login({ email: testUser.email, password: "correct-horse-battery" }),
      ),
      await captureError(
        register({ email: testUser.email, password: "correct-horse-battery" }),
      ),
      await captureError(refreshToken()),
      await captureError(logout()),
    ]

    for (const error of errors) {
      expect(isProblemError(error)).toBe(true)
      expect((error as ProblemError).status).toBe(401)
    }
    expect(calls).toEqual({ login: 1, register: 1, refresh: 1, logout: 1 })
    expect(meCalls).toBe(0)
    expect(getAccessToken()).toBe(OLD_TOKEN)
  })

  it("does not restore the session when logout happens during an in-flight refresh", async () => {
    const refreshGate = deferred<Response>()
    let refreshCalls = 0
    let meCalls = 0
    let protectedCalls = 0

    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return refreshGate.promise
      }),
      http.get(apiUrl("/users/me"), () => {
        meCalls += 1
        return HttpResponse.json(testUser)
      }),
      http.get(apiUrl("/users/17"), ({ request }) => {
        protectedCalls += 1
        if (authHeader(request) === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json(testUser)
        }
        return unauthorizedResponse()
      }),
      http.post(
        apiUrl("/auth/logout"),
        () => new HttpResponse(null, { status: 204 }),
      ),
    )

    setAccessToken(OLD_TOKEN)
    const store = createAuthSessionStore()
    const { clear } = seedQueryCache()
    store.setQueryCacheClearer(clear)

    const requestResult = getUser(17).then(
      () => null,
      (error: unknown) => error,
    )

    await vi.waitFor(() => expect(protectedCalls).toBe(1))
    await vi.waitFor(() => expect(refreshCalls).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 0))

    await expect(store.logout()).resolves.toEqual({ ok: true })
    expect(store.getState()).toEqual({
      status: "anonymous",
      user: null,
      reason: "logout",
    })
    expect(getAccessToken()).toBeNull()

    refreshGate.resolve(HttpResponse.json(refreshedAccessTokenResponse))
    const requestError = await requestResult

    expect(isProblemError(requestError)).toBe(true)
    expect((requestError as ProblemError).status).toBe(401)
    expect(meCalls).toBe(0)
    expect(protectedCalls).toBe(1)
    expect(store.getState()).toEqual({
      status: "anonymous",
      user: null,
      reason: "logout",
    })
    expect(getAccessToken()).toBeNull()
    expect(clear).toHaveBeenCalledTimes(1)
  })

  it("clears local state and reports logoutError when logout returns 401 without refreshing", async () => {
    let refreshCalls = 0
    let logoutCalls = 0

    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return HttpResponse.json(testAccessTokenResponse)
      }),
      http.get(apiUrl("/users/me"), () => HttpResponse.json(testUser)),
      http.post(apiUrl("/auth/logout"), () => {
        logoutCalls += 1
        return unauthorizedResponse()
      }),
    )

    const store = createAuthSessionStore()
    await store.bootstrap()
    const { queryClient, clear } = seedQueryCache()
    store.setQueryCacheClearer(clear)

    const result = await store.logout()

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(isProblemError(result.error)).toBe(true)
      expect((result.error as ProblemError).status).toBe(401)
    }
    expect(refreshCalls).toBe(1)
    expect(logoutCalls).toBe(1)
    expect(store.getState()).toMatchObject({
      status: "anonymous",
      user: null,
      reason: "logout",
    })
    expect(store.getState().logoutError).toBeDefined()
    expect(getAccessToken()).toBeNull()
    expect(clear).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(["private"])).toBeUndefined()
  })

  it("shares one refresh between bootstrap and a concurrent protected 401", async () => {
    const refreshGate = deferred<Response>()
    let refreshCalls = 0
    let meCalls = 0
    let protectedCalls = 0

    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return refreshGate.promise
      }),
      http.get(apiUrl("/users/me"), ({ request }) => {
        meCalls += 1
        if (authHeader(request) === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json(testUser)
        }
        return unauthorizedResponse()
      }),
      http.get(apiUrl("/users/17"), ({ request }) => {
        protectedCalls += 1
        if (authHeader(request) === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json(testUser)
        }
        return unauthorizedResponse()
      }),
    )

    setAccessToken(OLD_TOKEN)
    const store = createAuthSessionStore()
    const bootstrapPromise = store.bootstrap()
    const protectedPromise = getUser(17)

    await vi.waitFor(() => expect(refreshCalls).toBe(1))
    await vi.waitFor(() => expect(protectedCalls).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(refreshCalls).toBe(1)

    refreshGate.resolve(HttpResponse.json(refreshedAccessTokenResponse))

    await bootstrapPromise
    await expect(protectedPromise).resolves.toEqual(testUser)
    expect(refreshCalls).toBe(1)
    expect(meCalls).toBe(1)
    expect(protectedCalls).toBe(2)
    expect(store.getState()).toEqual({
      status: "authenticated",
      user: testUser,
    })
    expect(getAccessToken()).toBe(NEW_TOKEN)
  })

  it("performs only one refresh under React StrictMode and keeps token in memory only", async () => {
    let refreshCalls = 0

    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return HttpResponse.json(refreshedAccessTokenResponse)
      }),
      http.get(apiUrl("/users/me"), () => HttpResponse.json(testUser)),
    )

    const store = createAuthSessionStore()
    renderWithProviders(<p>Gotowe</p>, {
      withAuth: true,
      authStore: store,
      strictMode: true,
    })

    await vi.waitFor(() => {
      expect(store.getState()).toEqual({
        status: "authenticated",
        user: testUser,
      })
    })
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(refreshCalls).toBe(1)
    expect(getAccessToken()).toBe(NEW_TOKEN)
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    expect(document.cookie).not.toContain(NEW_TOKEN)
  })
})
