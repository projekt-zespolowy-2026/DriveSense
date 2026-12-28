import { describe, expect, it } from "vitest"

import {
  formatFileSize,
  getImportContentType,
  getImportResultPath,
  getRoleImportPath,
  IMPORT_EMPTY_FILE_ERROR,
  IMPORT_FORMAT_ERROR,
  IMPORT_TOO_LARGE_ERROR,
  MAX_IMPORT_FILE_SIZE_BYTES,
  validateImportFile,
} from "./trip-import"

describe("getImportContentType", () => {
  it("recognizes JSON and CSV extensions case-insensitively", () => {
    expect(getImportContentType("trip.json")).toBe("application/json")
    expect(getImportContentType("TRIP.JSON")).toBe("application/json")
    expect(getImportContentType("trip.csv")).toBe("text/csv")
    expect(getImportContentType("Trip.CSV")).toBe("text/csv")
  })

  it("rejects unsupported or ambiguous extensions", () => {
    expect(getImportContentType("trip.txt")).toBeNull()
    expect(getImportContentType("trip.json.txt")).toBeNull()
    expect(getImportContentType("trip")).toBeNull()
    expect(getImportContentType("trip.json.bak")).toBeNull()
  })
})

describe("validateImportFile", () => {
  it("accepts a supported file within the size limit", () => {
    expect(
      validateImportFile({ name: "trip.json", size: 128 }),
    ).toEqual({ ok: true, contentType: "application/json" })
    expect(validateImportFile({ name: "trip.csv", size: 128 })).toEqual({
      ok: true,
      contentType: "text/csv",
    })
  })

  it("accepts a file exactly at the size limit", () => {
    expect(
      validateImportFile({
        name: "trip.json",
        size: MAX_IMPORT_FILE_SIZE_BYTES,
      }),
    ).toEqual({ ok: true, contentType: "application/json" })
  })

  it("rejects unsupported extensions", () => {
    expect(validateImportFile({ name: "trip.txt", size: 128 })).toEqual({
      ok: false,
      message: IMPORT_FORMAT_ERROR,
    })
  })

  it("rejects empty files", () => {
    expect(validateImportFile({ name: "trip.json", size: 0 })).toEqual({
      ok: false,
      message: IMPORT_EMPTY_FILE_ERROR,
    })
  })

  it("rejects files above the size limit", () => {
    expect(
      validateImportFile({
        name: "trip.csv",
        size: MAX_IMPORT_FILE_SIZE_BYTES + 1,
      }),
    ).toEqual({ ok: false, message: IMPORT_TOO_LARGE_ERROR })
  })
})

describe("formatFileSize", () => {
  it("formats bytes, kilobytes and megabytes", () => {
    expect(formatFileSize(512)).toBe("512 B")
    expect(formatFileSize(1024)).toBe("1 KB")
    expect(formatFileSize(1536)).toBe("1,5 KB")
    expect(formatFileSize(2 * 1024 * 1024)).toBe("2 MB")
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe("2,5 MB")
  })
})

describe("import paths", () => {
  it("builds role-scoped import and result paths", () => {
    expect(getRoleImportPath("mechanic")).toBe("/mechanic/import")
    expect(getRoleImportPath("admin")).toBe("/admin/import")
    expect(getImportResultPath("mechanic", 42)).toBe("/mechanic/trips/42")
    expect(getImportResultPath("admin", 42)).toBe("/admin/trips/42")
  })
})
