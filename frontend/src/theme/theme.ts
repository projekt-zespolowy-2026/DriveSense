export type Theme = "light" | "dark"

export const THEME_STORAGE_KEY = "drivesense.theme"

const DARK_MEDIA_QUERY = "(prefers-color-scheme: dark)"
const REDUCED_MOTION_MEDIA_QUERY = "(prefers-reduced-motion: reduce)"

export function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark"
}

export function readStoredTheme(): Theme | null {
  if (typeof window === "undefined") {
    return null
  }

  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    return isTheme(stored) ? stored : null
  } catch {
    return null
  }
}

export function writeStoredTheme(theme: Theme): boolean {
  if (typeof window === "undefined") {
    return false
  }

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    return true
  } catch {
    return false
  }
}

export function getSystemTheme(): Theme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "light"
  }

  try {
    return window.matchMedia(DARK_MEDIA_QUERY).matches ? "dark" : "light"
  } catch {
    return "light"
  }
}

export function subscribeToSystemTheme(
  onChange: (theme: Theme) => void,
): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {}
  }

  let mediaQuery: MediaQueryList
  try {
    mediaQuery = window.matchMedia(DARK_MEDIA_QUERY)
  } catch {
    return () => {}
  }

  const listener = (event: MediaQueryListEvent) => {
    onChange(event.matches ? "dark" : "light")
  }

  if (typeof mediaQuery.addEventListener === "function") {
    mediaQuery.addEventListener("change", listener)
    return () => mediaQuery.removeEventListener("change", listener)
  }

  // Fallback for older browsers.
  if (typeof mediaQuery.addListener === "function") {
    mediaQuery.addListener(listener)
    return () => mediaQuery.removeListener(listener)
  }

  return () => {}
}

export function applyThemeToDocument(theme: Theme): void {
  if (typeof document === "undefined") {
    return
  }

  document.documentElement.classList.toggle("dark", theme === "dark")
  document.documentElement.style.colorScheme = theme
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false
  }

  try {
    return window.matchMedia(REDUCED_MOTION_MEDIA_QUERY).matches
  } catch {
    return false
  }
}
