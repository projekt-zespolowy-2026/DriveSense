import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  render,
  type RenderOptions,
  type RenderResult,
} from "@testing-library/react"
import { StrictMode, type ReactElement, type ReactNode } from "react"
import {
  createMemoryRouter,
  RouterProvider,
  type RouteObject,
} from "react-router"

import { AuthProvider } from "@/auth/AuthProvider"
import type { AuthSessionStore } from "@/auth/session-store"
import { Toaster } from "@/components/ui/toast"
import { ThemeProvider } from "@/theme/ThemeProvider"

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: Infinity,
      },
      mutations: {
        retry: false,
      },
    },
  })
}

export type RenderWithProvidersOptions = Omit<RenderOptions, "wrapper"> & {
  queryClient?: QueryClient
  withAuth?: boolean
  authStore?: AuthSessionStore
  strictMode?: boolean
}

export type RenderWithProvidersResult = RenderResult & {
  queryClient: QueryClient
}

export function renderWithProviders(
  ui: ReactElement,
  options: RenderWithProvidersOptions = {},
): RenderWithProvidersResult {
  const {
    queryClient = createTestQueryClient(),
    withAuth = false,
    authStore,
    strictMode = false,
    ...renderOptions
  } = options

  function Wrapper({ children }: { children: ReactNode }) {
    const content = (
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          {withAuth ? (
            <AuthProvider store={authStore}>
              <Toaster>{children}</Toaster>
            </AuthProvider>
          ) : (
            <Toaster>{children}</Toaster>
          )}
        </QueryClientProvider>
      </ThemeProvider>
    )

    return strictMode ? <StrictMode>{content}</StrictMode> : content
  }

  return {
    ...render(ui, { wrapper: Wrapper, ...renderOptions }),
    queryClient,
  }
}

export type RenderWithRouterOptions = Omit<
  RenderWithProvidersOptions,
  "wrapper"
> & {
  initialEntries?: string[]
}

export function renderWithRouter(
  routes: RouteObject[],
  options: RenderWithRouterOptions = {},
): RenderWithProvidersResult & {
  router: ReturnType<typeof createMemoryRouter>
} {
  const { initialEntries = ["/"], ...providerOptions } = options
  const router = createMemoryRouter(routes, { initialEntries })

  return {
    ...renderWithProviders(<RouterProvider router={router} />, providerOptions),
    router,
  }
}
