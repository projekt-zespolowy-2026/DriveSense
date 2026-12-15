import type { UserRole } from "@/api/generated/model"

import { getRoleHomePath } from "./role-home"
import type { AuthReason } from "./session-store"

const INTERNAL_ORIGIN = "https://drivesense.internal"
const MAX_DECODE_PASSES = 5

function containsControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code <= 0x1f || code === 0x7f) {
      return true
    }
  }
  return false
}

function normalizeInternalPath(candidate: string): string | null {
  if (candidate.length === 0) {
    return null
  }
  if (candidate !== candidate.trim()) {
    return null
  }
  if (!candidate.startsWith("/")) {
    return null
  }
  if (candidate.startsWith("//")) {
    return null
  }
  if (candidate.includes("\\")) {
    return null
  }
  if (containsControlCharacter(candidate)) {
    return null
  }

  let parsed: URL
  try {
    parsed = new URL(candidate, INTERNAL_ORIGIN)
  } catch {
    return null
  }

  if (parsed.origin !== INTERNAL_ORIGIN) {
    return null
  }
  if (parsed.username || parsed.password) {
    return null
  }
  if (!parsed.pathname.startsWith("/") || parsed.pathname.startsWith("//")) {
    return null
  }

  return `${parsed.pathname}${parsed.search}${parsed.hash}`
}

function isLoginPath(normalizedPath: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(normalizedPath, INTERNAL_ORIGIN)
  } catch {
    return true
  }
  const pathname = parsed.pathname.replace(/\/+$/, "") || "/"
  return pathname.toLowerCase() === "/login"
}

function violatesDecodedValue(decoded: string): boolean {
  const normalized = normalizeInternalPath(decoded)
  return !normalized || isLoginPath(normalized)
}

export function getSafeReturnTo(
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string" || value.length === 0) {
    return null
  }

  const normalized = normalizeInternalPath(value)
  if (!normalized || isLoginPath(normalized)) {
    return null
  }

  let current = value
  for (let pass = 0; pass < MAX_DECODE_PASSES; pass += 1) {
    let decoded: string
    try {
      decoded = decodeURIComponent(current)
    } catch {
      return normalized
    }
    if (decoded === current) {
      return normalized
    }
    if (violatesDecodedValue(decoded)) {
      return null
    }
    current = decoded
  }

  return null
}

export function buildLoginPath(returnTo?: string | null): string {
  const safeReturnTo = getSafeReturnTo(returnTo)
  if (!safeReturnTo) {
    return "/login"
  }
  const params = new URLSearchParams({ returnTo: safeReturnTo })
  return `/login?${params.toString()}`
}

export function getLoginRedirectPath(
  returnTo: string | null | undefined,
  reason?: AuthReason | null,
): string {
  if (reason === "logout") {
    return "/login"
  }
  return buildLoginPath(returnTo)
}

export function getReturnToFromSearch(search: string): string | null {
  return getSafeReturnTo(new URLSearchParams(search).get("returnTo"))
}

export function resolvePostLoginPath(
  role: UserRole,
  returnTo: string | null | undefined,
): string {
  return getSafeReturnTo(returnTo) ?? getRoleHomePath(role)
}
