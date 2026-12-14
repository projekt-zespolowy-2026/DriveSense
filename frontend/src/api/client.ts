import createClient from "openapi-fetch"

import { parseProblem, ProblemError } from "./problem"
import type { paths } from "./schema"

export const API_BASE_URL = "/api/v1"

export type ApiClientOptions = {
  baseUrl?: string
}

async function fetchWithProblemHandling(request: Request): Promise<Response> {
  const response = await globalThis.fetch(request)
  if (!response.ok) {
    throw new ProblemError(await parseProblem(response))
  }
  return response
}

export function createApiClient(options: ApiClientOptions = {}) {
  return createClient<paths>({
    baseUrl: options.baseUrl ?? API_BASE_URL,
    credentials: "include",
    fetch: fetchWithProblemHandling,
  })
}

export type ApiClient = ReturnType<typeof createApiClient>

export const apiClient = createApiClient()
