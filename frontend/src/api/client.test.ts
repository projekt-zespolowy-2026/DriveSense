import { http, HttpResponse } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"

import { createApiClient } from "./client"
import { isProblemError, ProblemError } from "./problem"
import { TEST_API_BASE_URL, testUser } from "../test/mocks/handlers"
import { server } from "../test/mocks/server"

function createTestClient() {
  return createApiClient({ baseUrl: TEST_API_BASE_URL })
}

async function captureError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error("Expected the request to fail")
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("api client", () => {
  it("returns data from a successful response", async () => {
    const { data, error } = await createTestClient().GET("/users/me")

    expect(error).toBeUndefined()
    expect(data).toEqual(testUser)
  })

  it("sends requests with credentials included", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch")

    await createTestClient().GET("/users/me")

    const request = fetchSpy.mock.calls[0]?.[0]
    expect(request).toBeInstanceOf(Request)
    expect((request as Request).url).toBe(`${TEST_API_BASE_URL}/users/me`)
    expect((request as Request).credentials).toBe("include")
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

    const error = await captureError(createTestClient().GET("/users/me"))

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

    const error = await captureError(createTestClient().GET("/users/me"))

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

    const error = await captureError(createTestClient().GET("/users/me"))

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

    const error = await captureError(createTestClient().GET("/users/me"))

    expect(error).toBeInstanceOf(Error)
    expect(isProblemError(error)).toBe(false)
  })
})
