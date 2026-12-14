import { http, HttpResponse } from "msw"

import type { components } from "../../api/schema"

export const TEST_API_BASE_URL = "http://localhost:3000/api/v1"

type User = components["schemas"]["User"]

export const testUser: User = {
  id: 17,
  email: "jan.kowalski@example.com",
  role: "driver",
  status: "active",
  created_at: "2026-11-01T09:00:00Z",
}

export const handlers = [
  http.get(`${TEST_API_BASE_URL}/users/me`, () => HttpResponse.json(testUser)),
]
