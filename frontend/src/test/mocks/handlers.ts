import { http, HttpResponse } from "msw"

import type { AccessTokenResponse, User } from "../../api/generated/model"

export const TEST_API_BASE_URL = "http://localhost:3000/api/v1"

export const testUser: User = {
  id: 17,
  email: "jan.kowalski@example.com",
  role: "driver",
  status: "active",
  created_at: "2026-11-01T09:00:00Z",
}

export const testAccessTokenResponse: AccessTokenResponse = {
  access_token: "test-access-token",
  token_type: "bearer",
  expires_in: 900,
}

export const testUnauthorizedProblem = {
  type: "urn:drivesense:problem:unauthorized",
  title: "Unauthorized",
  status: 401,
  detail: "Missing or invalid access token.",
}

export function unauthorizedResponse() {
  return HttpResponse.json(testUnauthorizedProblem, {
    status: 401,
    headers: { "Content-Type": "application/problem+json" },
  })
}

export const handlers = [
  http.post(`${TEST_API_BASE_URL}/auth/refresh`, () => unauthorizedResponse()),
  http.post(
    `${TEST_API_BASE_URL}/auth/logout`,
    () => new HttpResponse(null, { status: 204 }),
  ),
  http.get(`${TEST_API_BASE_URL}/users/me`, () => HttpResponse.json(testUser)),
]
