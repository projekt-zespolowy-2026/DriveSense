import { describe, expect, it } from "vitest"

import type { Problem } from "./generated/model"
import {
  FALLBACK_PROBLEM_TYPE,
  isProblemError,
  parseProblem,
  parseProblemPayload,
  ProblemError,
} from "./problem"

describe("parseProblemPayload", () => {
  it("parses all RFC 9457 fields including validation field errors", () => {
    const payload: Problem = {
      type: "urn:drivesense:problem:validation",
      title: "Validation failed",
      status: 422,
      detail: "One or more fields are invalid.",
      instance: "/api/v1/trips",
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

    expect(parseProblemPayload(payload)).toEqual(payload)
  })

  it("returns null for objects that are not valid problems", () => {
    expect(parseProblemPayload(null)).toBeNull()
    expect(parseProblemPayload([])).toBeNull()
    expect(parseProblemPayload({ message: "boom" })).toBeNull()
    expect(
      parseProblemPayload({ type: "about:blank", title: "Error" }),
    ).toBeNull()
    expect(
      parseProblemPayload({ type: "about:blank", title: "Error", status: "500" }),
    ).toBeNull()
  })
})

describe("parseProblem", () => {
  it("reads a valid problem response", async () => {
    const response = new Response(
      JSON.stringify({
        type: "urn:drivesense:problem:unauthorized",
        title: "Unauthorized",
        status: 401,
        detail: "Missing or invalid access token.",
        instance: "/api/v1/users/me",
      }),
      {
        status: 401,
        headers: { "Content-Type": "application/problem+json" },
      },
    )

    await expect(parseProblem(response)).resolves.toEqual({
      type: "urn:drivesense:problem:unauthorized",
      title: "Unauthorized",
      status: 401,
      detail: "Missing or invalid access token.",
      instance: "/api/v1/users/me",
    })
  })

  it("falls back when the body is not JSON", async () => {
    const response = new Response("<html>Bad Gateway</html>", {
      status: 502,
      statusText: "Bad Gateway",
      headers: { "Content-Type": "text/html" },
    })

    await expect(parseProblem(response)).resolves.toEqual({
      type: FALLBACK_PROBLEM_TYPE,
      title: "Bad Gateway",
      status: 502,
    })
  })

  it("falls back when the body is empty", async () => {
    const response = new Response(null, { status: 503 })

    await expect(parseProblem(response)).resolves.toEqual({
      type: FALLBACK_PROBLEM_TYPE,
      title: "HTTP 503",
      status: 503,
    })
  })

  it("falls back when the JSON body is not a problem", async () => {
    const response = new Response(JSON.stringify({ error: "oops" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    })

    await expect(parseProblem(response)).resolves.toEqual({
      type: FALLBACK_PROBLEM_TYPE,
      title: "HTTP 500",
      status: 500,
    })
  })
})

describe("ProblemError", () => {
  it("maps problem fields onto an Error subclass", () => {
    const problem: Problem = {
      type: "urn:drivesense:problem:validation",
      title: "Validation failed",
      status: 422,
      detail: "One or more fields are invalid.",
      instance: "/api/v1/trips",
      trace_id: "trace-123",
      errors: [
        { field: "vin", code: "invalid_format", message: "Invalid VIN." },
      ],
    }

    const error = new ProblemError(problem)

    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe("ProblemError")
    expect(error.message).toBe(problem.detail)
    expect(error.status).toBe(422)
    expect(error.type).toBe(problem.type)
    expect(error.title).toBe(problem.title)
    expect(error.detail).toBe(problem.detail)
    expect(error.instance).toBe(problem.instance)
    expect(error.trace_id).toBe(problem.trace_id)
    expect(error.errors).toEqual(problem.errors)
    expect(isProblemError(error)).toBe(true)
    expect(isProblemError(new Error("plain"))).toBe(false)
  })

  it("uses the title as the message when detail is absent", () => {
    const error = new ProblemError({
      type: "urn:drivesense:problem:not-found",
      title: "Not Found",
      status: 404,
    })

    expect(error.message).toBe("Not Found")
  })
})
