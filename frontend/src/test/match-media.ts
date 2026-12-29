import { vi } from "vitest"

type ChangeListener = (event: MediaQueryListEvent) => void

export interface MatchMediaMock {
  setSystemDark: (value: boolean) => void
  listenerCount: () => number
}

interface InstallMatchMediaMockOptions {
  systemDark?: boolean
  reducedMotion?: boolean
}

export function installMatchMediaMock({
  systemDark = false,
  reducedMotion = false,
}: InstallMatchMediaMockOptions = {}): MatchMediaMock {
  let dark = systemDark
  const listeners = new Set<ChangeListener>()

  const matches = (query: string): boolean => {
    if (query.includes("prefers-color-scheme")) {
      return dark
    }
    if (query.includes("prefers-reduced-motion")) {
      return reducedMotion
    }
    return false
  }

  const createMediaQueryList = (query: string): MediaQueryList =>
    ({
      get matches() {
        return matches(query)
      },
      media: query,
      onchange: null,
      addEventListener: (
        type: string,
        listener: ChangeListener | null,
      ): void => {
        if (type === "change" && listener) {
          listeners.add(listener)
        }
      },
      removeEventListener: (
        type: string,
        listener: ChangeListener | null,
      ): void => {
        if (type === "change" && listener) {
          listeners.delete(listener)
        }
      },
      addListener: (listener: ChangeListener | null): void => {
        if (listener) {
          listeners.add(listener)
        }
      },
      removeListener: (listener: ChangeListener | null): void => {
        if (listener) {
          listeners.delete(listener)
        }
      },
      dispatchEvent: (): boolean => true,
    }) as unknown as MediaQueryList

  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => createMediaQueryList(query)),
  )

  return {
    setSystemDark(value: boolean) {
      dark = value
      const event = {
        matches: value,
        media: "(prefers-color-scheme: dark)",
      } as MediaQueryListEvent
      for (const listener of listeners) {
        listener(event)
      }
    },
    listenerCount() {
      return listeners.size
    },
  }
}
