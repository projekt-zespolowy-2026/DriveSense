import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterAll, afterEach, beforeAll, vi } from "vitest"

import { resetAuthSession } from "@/auth/session-store"
import { THEME_STORAGE_KEY } from "@/theme/theme"

import { server } from "./mocks/server"

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" })
})

afterEach(() => {
  cleanup()
  resetAuthSession()
  localStorage.removeItem(THEME_STORAGE_KEY)
  document.documentElement.classList.remove("dark")
  document.documentElement.style.colorScheme = ""
  server.resetHandlers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

afterAll(() => {
  server.close()
})
