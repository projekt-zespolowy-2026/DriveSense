import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import type { Trip, TripIngestResult } from "@/api/generated/model"
import {
  TEST_API_BASE_URL,
  validationResponse,
} from "@/test/mocks/handlers"
import { server } from "@/test/mocks/server"

import { importTripFile } from "./trip-import"

const trip: Trip = {
  id: 42,
  device_id: "ESP32",
  vehicle_id: 7,
  vin: "WVGZZZ1TZ6W121203",
  start_time: "2026-11-03T11:01:40Z",
  end_time: "2026-11-03T11:02:10Z",
  source: "import_csv",
  dtc_codes: ["P0115"],
  created_at: "2026-11-03T11:02:10Z",
}

const result: TripIngestResult = { trip, duplicate: false }

describe("importTripFile", () => {
  it("sends raw JSON with application/json and returns the result", async () => {
    let received: { contentType: string | null; body: string } | null = null
    server.use(
      http.post(`${TEST_API_BASE_URL}/trips/import`, async ({ request }) => {
        received = {
          contentType: request.headers.get("Content-Type"),
          body: await request.text(),
        }
        return HttpResponse.json(result, { status: 201 })
      }),
    )

    const body = '{"device_id":"ESP32","telemetry":[]}'
    await expect(
      importTripFile({ body, contentType: "application/json" }),
    ).resolves.toEqual(result)
    expect(received).toEqual({
      contentType: "application/json",
      body,
    })
  })

  it("sends raw CSV with text/csv and returns a duplicate result", async () => {
    let received: { contentType: string | null; body: string } | null = null
    server.use(
      http.post(`${TEST_API_BASE_URL}/trips/import`, async ({ request }) => {
        received = {
          contentType: request.headers.get("Content-Type"),
          body: await request.text(),
        }
        return HttpResponse.json(
          { trip, duplicate: true } satisfies TripIngestResult,
          { status: 200 },
        )
      }),
    )

    const body = "device_id,vin\nESP32,WVGZZZ1TZ6W121203\n"
    await expect(
      importTripFile({ body, contentType: "text/csv" }),
    ).resolves.toEqual({ trip, duplicate: true })
    expect(received).toEqual({ contentType: "text/csv", body })
  })

  it("throws a ProblemError with validation fields on 422", async () => {
    server.use(
      http.post(`${TEST_API_BASE_URL}/trips/import`, () =>
        validationResponse([
          {
            field: "telemetry[0].load",
            code: "less_than_equal",
            message: "Input should be less than or equal to 100.",
          },
        ]),
      ),
    )

    await expect(
      importTripFile({ body: "{}", contentType: "application/json" }),
    ).rejects.toMatchObject({
      status: 422,
      errors: [
        {
          field: "telemetry[0].load",
          message: "Input should be less than or equal to 100.",
        },
      ],
    })
  })
})
