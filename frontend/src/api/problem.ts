import type { components } from "./schema"

export type Problem = components["schemas"]["Problem"]
export type FieldError = components["schemas"]["FieldError"]

export const FALLBACK_PROBLEM_TYPE = "about:blank"

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function parseFieldError(value: unknown): FieldError | null {
  if (!isRecord(value)) {
    return null
  }
  if (
    typeof value.field !== "string" ||
    typeof value.code !== "string" ||
    typeof value.message !== "string"
  ) {
    return null
  }
  return {
    field: value.field,
    code: value.code,
    message: value.message,
  }
}

function parseErrors(value: unknown): FieldError[] | undefined {
  if (!Array.isArray(value)) {
    return undefined
  }

  const errors: FieldError[] = []
  for (const item of value) {
    const error = parseFieldError(item)
    if (error) {
      errors.push(error)
    }
  }
  return errors
}

export function parseProblemPayload(payload: unknown): Problem | null {
  if (!isRecord(payload)) {
    return null
  }
  if (
    typeof payload.type !== "string" ||
    typeof payload.title !== "string" ||
    typeof payload.status !== "number" ||
    !Number.isInteger(payload.status)
  ) {
    return null
  }

  const problem: Problem = {
    type: payload.type,
    title: payload.title,
    status: payload.status,
  }

  if (typeof payload.detail === "string") {
    problem.detail = payload.detail
  }
  if (typeof payload.instance === "string") {
    problem.instance = payload.instance
  }
  if (typeof payload.trace_id === "string") {
    problem.trace_id = payload.trace_id
  }

  const errors = parseErrors(payload.errors)
  if (errors !== undefined) {
    problem.errors = errors
  }

  return problem
}

export function createFallbackProblem(
  status: number,
  statusText = "",
): Problem {
  return {
    type: FALLBACK_PROBLEM_TYPE,
    title: statusText || `HTTP ${status}`,
    status,
  }
}

export async function parseProblem(response: Response): Promise<Problem> {
  const fallback = createFallbackProblem(response.status, response.statusText)

  let body: string
  try {
    body = await response.text()
  } catch {
    return fallback
  }

  if (!body.trim()) {
    return fallback
  }

  let payload: unknown
  try {
    payload = JSON.parse(body)
  } catch {
    return fallback
  }

  return parseProblemPayload(payload) ?? fallback
}

export class ProblemError extends Error {
  readonly status: number
  readonly type: string
  readonly title: string
  readonly detail?: string
  readonly instance?: string
  readonly errors?: FieldError[]
  readonly trace_id?: string

  constructor(problem: Problem) {
    super(problem.detail ?? problem.title)
    this.name = "ProblemError"
    this.status = problem.status
    this.type = problem.type
    this.title = problem.title
    this.detail = problem.detail
    this.instance = problem.instance
    this.errors = problem.errors
    this.trace_id = problem.trace_id
  }
}

export function isProblemError(value: unknown): value is ProblemError {
  return value instanceof ProblemError
}
