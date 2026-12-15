import { http, HttpResponse } from "msw"
import { describe, expect, it, vi } from "vitest"

import { setAccessToken } from "../auth/token-store"
import {
  getCurrentUser,
  login,
  logout,
  refreshToken,
  register,
} from "./generated"
import { apiFetch } from "./mutator"
import { isProblemError, ProblemError } from "./problem"
import {
  TEST_API_BASE_URL,
  testUser,
} from "../test/mocks/handlers"
import { server } from "../test/mocks/server"

const testLoginRequest = {
  email: testUser.email,
  password: "correct-horse-battery",
}

const testAccessToken = {
  access_token: "access-token",
  token_type: "bearer" as const,
  expires_in: 900,
}

async function captureError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error("Expected the request to fail")
}

describe("api mutator and generated functions", () => {
  it("returns data from a successful generated query function", async () => {
    await expect(getCurrentUser()).resolves.toEqual(testUser)
  })

  it("sends relative /api/v1 requests with credentials included", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch")

    await getCurrentUser()

    const [url, init] = fetchSpy.mock.calls[0] ?? []
    expect(url).toBe("/api/v1/users/me")
    expect(init).toMatchObject({
      method: "GET",
      credentials: "include",
    })
    expect(new Headers(init?.headers).get("Authorization")).toBeNull()
  })

  it("attaches the in-memory Bearer token to protected requests", async () => {
    setAccessToken("session-access-token")
    const fetchSpy = vi.spyOn(globalThis, "fetch")

    await getCurrentUser()

    const [url, init] = fetchSpy.mock.calls[0] ?? []
    expect(url).toBe("/api/v1/users/me")
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer session-access-token",
    )
    expect(init).toMatchObject({ credentials: "include" })
  })

  it("does not attach Authorization to public auth endpoints", async () => {
    setAccessToken("session-access-token")
    const fetchSpy = vi.spyOn(globalThis, "fetch")
    server.use(
      http.post(`${TEST_API_BASE_URL}/auth/login`, () =>
        HttpResponse.json(testAccessToken),
      ),
      http.post(`${TEST_API_BASE_URL}/auth/register`, () =>
        HttpResponse.json(testUser),
      ),
      http.post(`${TEST_API_BASE_URL}/auth/refresh`, () =>
        HttpResponse.json(testAccessToken),
      ),
      http.post(
        `${TEST_API_BASE_URL}/auth/logout`,
        () => new HttpResponse(null, { status: 204 }),
      ),
    )

    await login(testLoginRequest)
    await register({
      email: testUser.email,
      password: "correct-horse-battery",
    })
    await refreshToken()
    await logout()

    expect(fetchSpy).toHaveBeenCalledTimes(4)
    for (const [, init] of fetchSpy.mock.calls) {
      const headers = new Headers(init?.headers)
      expect(headers.get("Authorization")).toBeNull()
      expect(init?.credentials).toBe("include")
    }
  })

  it("sends JSON request bodies and headers from generated mutations", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch")
    server.use(
      http.post(`${TEST_API_BASE_URL}/auth/login`, () =>
        HttpResponse.json(testAccessToken),
      ),
    )

    await expect(login(testLoginRequest)).resolves.toEqual(testAccessToken)

    const [url, init] = fetchSpy.mock.calls[0] ?? []
    expect(url).toBe("/api/v1/auth/login")
    expect(init?.method).toBe("POST")
    expect(new Headers(init?.headers).get("Content-Type")).toBe(
      "application/json",
    )
    expect(init?.body).toBe(JSON.stringify(testLoginRequest))
  })

  it("serializes object JSON bodies passed to apiFetch directly", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch")
    server.use(
      http.post(`${TEST_API_BASE_URL}/echo`, () => HttpResponse.json(testUser)),
    )

    await expect(
      apiFetch("/api/v1/echo", {
        method: "POST",
        body: { email: testUser.email },
      }),
    ).resolves.toEqual(testUser)

    const [, init] = fetchSpy.mock.calls[0] ?? []
    expect(new Headers(init?.headers).get("Content-Type")).toBe(
      "application/json",
    )
    expect(init?.body).toBe(JSON.stringify({ email: testUser.email }))
  })

  it("handles a 204 No Content response without parsing a body", async () => {
    server.use(
      http.post(
        `${TEST_API_BASE_URL}/auth/logout`,
        () => new HttpResponse(null, { status: 204 }),
      ),
    )

    await expect(logout()).resolves.toBeUndefined()
  })

  it("handles an empty 200 response without parsing a body", async () => {
    server.use(
      http.get(
        `${TEST_API_BASE_URL}/empty`,
        () => new HttpResponse(null, { status: 200 }),
      ),
    )

    await expect(apiFetch("/api/v1/empty")).resolves.toBeUndefined()
  })

  it("throws a ProblemError with RFC 9457 fields and validation errors", async () => {
    const problem = {
      type: "urn:drivesense:problem:validation",
      title: "Validation failed",
      status: 422,
      detail: "One or more fields are invalid.",
      instance: "/api/v1/users/me",
      trace_id: "4bf92f3577b34da6a3ce929d0e0e4736",
      errors: [
        {
          field: "vin",
          code: "invalid_format",
          message: "String should match pattern.",
        },
        {
          field: "telemetry[1].t",
          code: "not_continuous",
          message: "t must be continuous from 0.",
        },
      ],
    }
    server.use(
      http.get(`${TEST_API_BASE_URL}/users/me`, () =>
        HttpResponse.json(problem, {
          status: 422,
          headers: { "Content-Type": "application/problem+json" },
        }),
      ),
    )

    const error = await captureError(getCurrentUser())

    expect(error).toBeInstanceOf(ProblemError)
    expect(isProblemError(error)).toBe(true)
    expect(error).toMatchObject(problem)
  })

  it("throws a fallback ProblemError when the error body is not JSON", async () => {
    server.use(
      http.get(
        `${TEST_API_BASE_URL}/users/me`,
        () =>
          new HttpResponse("<html>Service unavailable</html>", {
            status: 503,
            statusText: "Service Unavailable",
            headers: { "Content-Type": "text/html" },
          }),
      ),
    )

    const error = await captureError(getCurrentUser())

    expect(error).toBeInstanceOf(ProblemError)
    expect(error).toMatchObject({
      type: "about:blank",
      title: "Service Unavailable",
      status: 503,
      message: "Service Unavailable",
    })
    expect((error as ProblemError).detail).toBeUndefined()
  })

  it("throws a fallback ProblemError when the error body is malformed JSON", async () => {
    server.use(
      http.get(`${TEST_API_BASE_URL}/users/me`, () =>
        HttpResponse.json({ unexpected: "shape" }, { status: 500 }),
      ),
    )

    const error = await captureError(getCurrentUser())

    expect(error).toBeInstanceOf(ProblemError)
    expect(error).toMatchObject({
      type: "about:blank",
      title: "Internal Server Error",
      status: 500,
    })
    expect((error as ProblemError).detail).toBeUndefined()
  })

  it("propagates network failures as errors", async () => {
    server.use(
      http.get(`${TEST_API_BASE_URL}/users/me`, () => HttpResponse.error()),
    )

    const error = await captureError(getCurrentUser())

    expect(error).toBeInstanceOf(Error)
    expect(isProblemError(error)).toBe(false)
  })
})
