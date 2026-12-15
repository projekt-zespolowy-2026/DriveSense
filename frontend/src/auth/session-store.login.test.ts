import { http, HttpResponse } from "msw"
import { describe, expect, it, vi } from "vitest"

import { isProblemError, ProblemError } from "../api/problem"
import {
  TEST_API_BASE_URL,
  problemResponse,
  testAccessTokenResponse,
  testMechanicUser,
  testUser,
  unauthorizedResponse,
  validationResponse,
} from "../test/mocks/handlers"
import { server } from "../test/mocks/server"
import { createAuthSessionStore } from "./session-store"
import { getAccessToken, setAccessToken } from "./token-store"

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

describe("auth session store login", () => {
  it("logs in with a trimmed email, stores the token and loads the user", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch")
    let loginAuthorization: string | null = null
    let loginBody: unknown = null
    let meAuthorization: string | null = null

    server.use(
      http.post(apiUrl("/auth/login"), async ({ request }) => {
        loginAuthorization = request.headers.get("Authorization")
        loginBody = await request.json()
        return HttpResponse.json(testAccessTokenResponse)
      }),
      http.get(apiUrl("/users/me"), ({ request }) => {
        meAuthorization = request.headers.get("Authorization")
        return HttpResponse.json(testMechanicUser)
      }),
    )
    const store = createAuthSessionStore()
    setAccessToken("stale-access-token")

    const result = await store.login("  anna.nowak@example.com  ", "secret-pass")

    expect(result).toEqual({ ok: true, user: testMechanicUser })
    expect(store.getState()).toEqual({
      status: "authenticated",
      user: testMechanicUser,
    })
    expect(getAccessToken()).toBe(testAccessTokenResponse.access_token)
    expect(loginAuthorization).toBeNull()
    expect(loginBody).toEqual({
      email: "anna.nowak@example.com",
      password: "secret-pass",
    })
    expect(meAuthorization).toBe(
      `Bearer ${testAccessTokenResponse.access_token}`,
    )

    const [loginCall, meCall] = fetchSpy.mock.calls
    expect(loginCall?.[0]).toBe("/api/v1/auth/login")
    expect(loginCall?.[1]).toMatchObject({
      method: "POST",
      credentials: "include",
    })
    expect(new Headers(loginCall?.[1]?.headers).get("Content-Type")).toBe(
      "application/json",
    )
    expect(meCall?.[0]).toBe("/api/v1/users/me")
    expect(meCall?.[1]).toMatchObject({
      method: "GET",
      credentials: "include",
    })
  })

  it("does not leave a session on 401 and clears any stale token", async () => {
    let meCalls = 0
    server.use(
      http.post(apiUrl("/auth/login"), () => unauthorizedResponse()),
      http.get(apiUrl("/users/me"), () => {
        meCalls += 1
        return HttpResponse.json(testUser)
      }),
    )
    const store = createAuthSessionStore()
    setAccessToken("stale-access-token")

    const result = await store.login("jan.kowalski@example.com", "wrong-pass")

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(isProblemError(result.error)).toBe(true)
      expect((result.error as ProblemError).status).toBe(401)
    }
    expect(store.getState()).toEqual({ status: "anonymous", user: null })
    expect(getAccessToken()).toBeNull()
    expect(meCalls).toBe(0)
  })

  it("propagates 422 validation errors without authenticating", async () => {
    server.use(
      http.post(apiUrl("/auth/login"), () =>
        validationResponse([
          {
            field: "email",
            code: "invalid_format",
            message: "Nieprawidłowy format adresu e-mail.",
          },
        ]),
      ),
    )
    const store = createAuthSessionStore()

    const result = await store.login("not-an-email", "some-password")

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(isProblemError(result.error)).toBe(true)
      const error = result.error as ProblemError
      expect(error.status).toBe(422)
      expect(error.errors).toEqual([
        {
          field: "email",
          code: "invalid_format",
          message: "Nieprawidłowy format adresu e-mail.",
        },
      ])
    }
    expect(store.getState()).toEqual({ status: "anonymous", user: null })
    expect(getAccessToken()).toBeNull()
  })

  it("clears the token and stays anonymous when /users/me fails after login", async () => {
    server.use(
      http.post(apiUrl("/auth/login"), () =>
        HttpResponse.json(testAccessTokenResponse),
      ),
      http.get(apiUrl("/users/me"), () => problemResponse(500)),
    )
    const store = createAuthSessionStore()

    const result = await store.login("jan.kowalski@example.com", "secret-pass")

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(isProblemError(result.error)).toBe(true)
      expect((result.error as ProblemError).status).toBe(500)
    }
    expect(store.getState()).toEqual({ status: "anonymous", user: null })
    expect(getAccessToken()).toBeNull()
  })

  it("stays anonymous on a network failure during login", async () => {
    server.use(
      http.post(apiUrl("/auth/login"), () => HttpResponse.error()),
    )
    const store = createAuthSessionStore()

    const result = await store.login("jan.kowalski@example.com", "secret-pass")

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(isProblemError(result.error)).toBe(false)
    }
    expect(store.getState()).toEqual({ status: "anonymous", user: null })
    expect(getAccessToken()).toBeNull()
  })

  it("ignores a login response that resolves after the session was reset", async () => {
    let loginCalls = 0
    let meCalls = 0
    const gate = deferred<Response>()
    server.use(
      http.post(apiUrl("/auth/login"), () => {
        loginCalls += 1
        return gate.promise
      }),
      http.get(apiUrl("/users/me"), () => {
        meCalls += 1
        return HttpResponse.json(testUser)
      }),
    )
    const store = createAuthSessionStore()

    const loginPromise = store.login("jan.kowalski@example.com", "secret-pass")
    await vi.waitFor(() => expect(loginCalls).toBe(1))
    store.reset()
    gate.resolve(HttpResponse.json(testAccessTokenResponse))

    const result = await loginPromise

    expect(result.ok).toBe(false)
    expect(store.getState()).toEqual({ status: "checking", user: null })
    expect(getAccessToken()).toBeNull()
    expect(meCalls).toBe(0)
  })
})
