import { QueryClient } from "@tanstack/react-query"

import { isProblemError } from "@/api/problem"

export const MAX_QUERY_RETRIES = 3

export function shouldRetryQuery(
  failureCount: number,
  error: unknown,
): boolean {
  if (isProblemError(error) && error.status >= 400 && error.status < 500) {
    return false
  }

  return failureCount < MAX_QUERY_RETRIES
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: shouldRetryQuery,
      },
      mutations: {
        retry: false,
      },
    },
  })
}
