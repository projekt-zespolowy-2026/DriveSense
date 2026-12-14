import { describe, expect, it } from "vitest"

import { ProblemError } from "@/api/problem"
import {
  createQueryClient,
  MAX_QUERY_RETRIES,
  shouldRetryQuery,
} from "./query-client"

function createProblemError(status: number): ProblemError {
  return new ProblemError({
    type: `urn:drivesense:problem:status-${status}`,
    title: `HTTP ${status}`,
    status,
  })
}

describe("shouldRetryQuery", () => {
  it.each([400, 401, 403, 404, 409, 422])(
    "never retries a %i ProblemError",
    (status) => {
      expect(shouldRetryQuery(0, createProblemError(status))).toBe(false)
      expect(shouldRetryQuery(1, createProblemError(status))).toBe(false)
    },
  )

  it("retries 5xx ProblemErrors until the retry limit", () => {
    expect(shouldRetryQuery(0, createProblemError(500))).toBe(true)
    expect(
      shouldRetryQuery(MAX_QUERY_RETRIES - 1, createProblemError(503)),
    ).toBe(true)
    expect(shouldRetryQuery(MAX_QUERY_RETRIES, createProblemError(503))).toBe(
      false,
    )
  })

  it("retries network errors until the retry limit", () => {
    expect(shouldRetryQuery(0, new TypeError("Failed to fetch"))).toBe(true)
    expect(
      shouldRetryQuery(MAX_QUERY_RETRIES - 1, new Error("network failure")),
    ).toBe(true)
    expect(
      shouldRetryQuery(MAX_QUERY_RETRIES, new Error("network failure")),
    ).toBe(false)
  })
})

describe("createQueryClient", () => {
  it("uses the retry policy for queries and disables mutation retries", () => {
    const queryClient = createQueryClient()
    const defaults = queryClient.getDefaultOptions()

    expect(defaults.queries?.retry).toBe(shouldRetryQuery)
    expect(defaults.mutations?.retry).toBe(false)

    queryClient.clear()
  })
})
