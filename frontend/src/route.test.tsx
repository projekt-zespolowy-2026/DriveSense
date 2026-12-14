import { act, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import {
  TEST_API_BASE_URL,
  testAccessTokenResponse,
} from "./test/mocks/handlers"
import { server } from "./test/mocks/server"
import { renderWithRouter } from "./test/render"
import { routes } from "./route"

const apiUrl = (path: string) => `${TEST_API_BASE_URL}${path}`

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe("protected routes", () => {
  it.each([
    ["/driver", "Kierowca"],
    ["/mechanic", "Mechanik"],
    ["/admin", "Administrator"],
  ])(
    "redirects anonymous users from %s to /login",
    async (path, heading) => {
      const { router } = renderWithRouter(routes, {
        initialEntries: [path],
        withAuth: true,
      })

      expect(
        await screen.findByRole("heading", { name: "Logowanie" }),
      ).toBeInTheDocument()
      expect(router.state.location.pathname).toBe("/login")
      expect(router.state.historyAction).toBe("REPLACE")
      expect(
        screen.queryByRole("heading", { name: heading }),
      ).not.toBeInTheDocument()
    },
  )

  it.each([
    ["/driver", "Kierowca"],
    ["/mechanic", "Mechanik"],
    ["/admin", "Administrator"],
  ])("allows authenticated users on %s", async (path, heading) => {
    server.use(
      http.post(apiUrl("/auth/refresh"), () =>
        HttpResponse.json(testAccessTokenResponse),
      ),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: [path],
      withAuth: true,
    })

    expect(
      await screen.findByRole("heading", { name: heading }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(path)
    expect(
      screen.queryByRole("heading", { name: "Logowanie" }),
    ).not.toBeInTheDocument()
  })

  it("shows a checking loader while bootstrapping and no protected content", async () => {
    let refreshCalls = 0
    const gate = deferred<Response>()
    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return gate.promise
      }),
    )
    renderWithRouter(routes, {
      initialEntries: ["/driver"],
      withAuth: true,
    })

    expect(screen.getByRole("status")).toHaveTextContent("Sprawdzanie sesji…")
    expect(
      screen.queryByRole("heading", { name: "Kierowca" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Logowanie" }),
    ).not.toBeInTheDocument()

    await act(async () => {
      gate.resolve(HttpResponse.json(testAccessTokenResponse))
    })

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()
    expect(refreshCalls).toBe(1)
  })

  it("shows a retryable error screen and recovers on retry", async () => {
    const user = userEvent.setup()
    let refreshCalls = 0
    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        if (refreshCalls === 1) {
          return HttpResponse.json(
            {
              type: "urn:drivesense:problem:internal",
              title: "Internal Server Error",
              status: 500,
            },
            {
              status: 500,
              headers: { "Content-Type": "application/problem+json" },
            },
          )
        }
        return HttpResponse.json(testAccessTokenResponse)
      }),
    )
    const { router } = renderWithRouter(routes, {
      initialEntries: ["/driver"],
      withAuth: true,
    })

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nie udało się sprawdzić sesji",
    )
    expect(
      screen.queryByRole("heading", { name: "Kierowca" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("heading", { name: "Logowanie" }),
    ).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/driver")

    await user.click(
      screen.getByRole("button", { name: "Spróbuj ponownie" }),
    )

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()
    expect(refreshCalls).toBe(2)
    expect(router.state.location.pathname).toBe("/driver")
  })

  it("performs only one refresh bootstrap under React StrictMode", async () => {
    let refreshCalls = 0
    server.use(
      http.post(apiUrl("/auth/refresh"), () => {
        refreshCalls += 1
        return HttpResponse.json(testAccessTokenResponse)
      }),
    )
    renderWithRouter(routes, {
      initialEntries: ["/driver"],
      withAuth: true,
      strictMode: true,
    })

    expect(
      await screen.findByRole("heading", { name: "Kierowca" }),
    ).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(refreshCalls).toBe(1)
  })
})
