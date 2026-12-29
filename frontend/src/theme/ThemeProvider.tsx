import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"

import {
  applyThemeToDocument,
  getSystemTheme,
  readStoredTheme,
  subscribeToSystemTheme,
  writeStoredTheme,
  type Theme,
} from "./theme"
import { ThemeContext } from "./theme-context"

interface ThemeState {
  theme: Theme
  followsSystem: boolean
}

function getInitialState(): ThemeState {
  const stored = readStoredTheme()
  if (stored) {
    return { theme: stored, followsSystem: false }
  }
  return { theme: getSystemTheme(), followsSystem: true }
}

export interface ThemeProviderProps {
  children: ReactNode
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const [state, setState] = useState<ThemeState>(getInitialState)

  useLayoutEffect(() => {
    applyThemeToDocument(state.theme)
  }, [state.theme])

  useEffect(() => {
    if (!state.followsSystem) {
      return
    }

    return subscribeToSystemTheme((systemTheme) => {
      setState((current) =>
        current.followsSystem ? { ...current, theme: systemTheme } : current,
      )
    })
  }, [state.followsSystem])

  useEffect(() => {
    if (!state.followsSystem) {
      writeStoredTheme(state.theme)
    }
  }, [state.followsSystem, state.theme])

  const toggleTheme = useCallback(() => {
    setState((current) => ({
      theme: current.theme === "dark" ? "light" : "dark",
      followsSystem: false,
    }))
  }, [])

  const value = useMemo(
    () => ({ theme: state.theme, toggleTheme }),
    [state.theme, toggleTheme],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
