import { http, HttpResponse } from "msw"

import type {
  AccessTokenResponse,
  Device,
  FieldError,
  Problem,
  User,
  Vehicle,
} from "../../api/generated/model"

export const TEST_API_BASE_URL = "http://localhost:3000/api/v1"

export const testUser: User = {
  id: 17,
  email: "jan.kowalski@example.com",
  role: "driver",
  status: "active",
  created_at: "2026-11-01T09:00:00Z",
}

export const testMechanicUser: User = {
  id: 18,
  email: "anna.nowak@example.com",
  role: "mechanic",
  status: "active",
  created_at: "2026-11-01T09:00:00Z",
}

export const testAdminUser: User = {
  id: 1,
  email: "admin@example.com",
  role: "admin",
  status: "active",
  created_at: "2026-11-01T09:00:00Z",
}

export const testUsersByRole = {
  driver: testUser,
  mechanic: testMechanicUser,
  admin: testAdminUser,
} as const satisfies Record<User["role"], User>

export const testVehicle: Vehicle = {
  id: 7,
  vin: "WAUZZZ8V0JA123456",
  make: "Skoda",
  model: "Octavia",
  year: 2021,
  owner_id: testUser.id,
  status: "active",
}

export const testDevice: Device = {
  id: 1,
  device_id: "ESP32",
  vehicle_id: testVehicle.id,
  status: "active",
  last_seen_at: "2026-11-01T11:06:41Z",
}

export const testAccessTokenResponse: AccessTokenResponse = {
  access_token: "test-access-token",
  token_type: "bearer",
  expires_in: 900,
}

export const testLoginRequest = {
  email: "jan.kowalski@example.com",
  password: "correct-horse-battery-staple",
}

export const testUnauthorizedProblem: Problem = {
  type: "urn:drivesense:problem:unauthorized",
  title: "Unauthorized",
  status: 401,
  detail: "Missing or invalid access token.",
}

export const testValidationProblem: Problem = {
  type: "urn:drivesense:problem:validation",
  title: "Validation failed",
  status: 422,
  detail: "One or more fields are invalid.",
  errors: [
    {
      field: "email",
      code: "invalid_format",
      message: "Nieprawidłowy format adresu e-mail.",
    },
  ],
}

export function unauthorizedResponse() {
  return HttpResponse.json(testUnauthorizedProblem, {
    status: 401,
    headers: { "Content-Type": "application/problem+json" },
  })
}

export function validationResponse(errors: FieldError[]) {
  return HttpResponse.json(
    {
      type: "urn:drivesense:problem:validation",
      title: "Validation failed",
      status: 422,
      detail: "One or more fields are invalid.",
      errors,
    } satisfies Problem,
    {
      status: 422,
      headers: { "Content-Type": "application/problem+json" },
    },
  )
}

export function problemResponse(
  status: number,
  title = `HTTP ${status}`,
  type = "about:blank",
) {
  return HttpResponse.json(
    { type, title, status } satisfies Problem,
    {
      status,
      headers: { "Content-Type": "application/problem+json" },
    },
  )
}

export const handlers = [
  http.post(`${TEST_API_BASE_URL}/auth/login`, () =>
    HttpResponse.json(testAccessTokenResponse),
  ),
  http.post(`${TEST_API_BASE_URL}/auth/refresh`, () => unauthorizedResponse()),
  http.post(
    `${TEST_API_BASE_URL}/auth/logout`,
    () => new HttpResponse(null, { status: 204 }),
  ),
  http.get(`${TEST_API_BASE_URL}/users/me`, () => HttpResponse.json(testUser)),
  http.get(`${TEST_API_BASE_URL}/users`, () =>
    HttpResponse.json({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    }),
  ),
  http.get(`${TEST_API_BASE_URL}/vehicles`, () =>
    HttpResponse.json({
      items: [],
      total: 0,
      limit: 200,
      offset: 0,
    }),
  ),
  http.get(`${TEST_API_BASE_URL}/devices`, () =>
    HttpResponse.json({
      items: [],
      total: 0,
      limit: 20,
      offset: 0,
    }),
  ),
  http.get(`${TEST_API_BASE_URL}/trips`, () =>
    HttpResponse.json({
      items: [],
      total: 0,
      limit: 20,
      offset: 0,
    }),
  ),
]
