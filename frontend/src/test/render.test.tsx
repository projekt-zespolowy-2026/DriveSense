import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"

import { useGetCurrentUser } from "@/api/generated/users/users"
import { isProblemError } from "@/api/problem"
import { toast } from "@/components/ui/toast"
import { renderWithProviders } from "./render"
import { TEST_API_BASE_URL, testUser } from "./mocks/handlers"
import { server } from "./mocks/server"

function CurrentUser() {
  const { data, isPending, isError } = useGetCurrentUser()

  if (isPending) {
    return <p>Ładowanie…</p>
  }

  if (isError || !data) {
    return <p>Nie udało się pobrać użytkownika</p>
  }

  return <p>{data.email}</p>
}

function CurrentUserError() {
  const { error, isError } = useGetCurrentUser()

  if (!isError) {
    return <p>Ładowanie…</p>
  }

  return (
    <p>
      {isProblemError(error)
        ? `${error.status}: ${error.title}`
        : "Nieznany błąd"}
    </p>
  )
}

function ToastTrigger() {
  return (
    <button
      type="button"
      onClick={() => {
        toast.add({
          title: "Zapisano",
          description: "Zmiany zostały zapisane.",
          type: "success",
        })
      }}
    >
      Pokaż powiadomienie
    </button>
  )
}

describe("renderWithProviders", () => {
  it("renders through a fresh QueryClient with an MSW-backed generated hook", async () => {
    const first = renderWithProviders(<CurrentUser />)

    expect(screen.getByText("Ładowanie…")).toBeInTheDocument()
    expect(await screen.findByText(testUser.email)).toBeInTheDocument()
    expect(first.queryClient.getDefaultOptions().queries?.retry).toBe(false)

    const second = renderWithProviders(<CurrentUser />)

    expect(second.queryClient).not.toBe(first.queryClient)
    expect(await screen.findByText(testUser.email)).toBeInTheDocument()
  })

  it("exposes generated hook errors as ProblemError", async () => {
    server.use(
      http.get(`${TEST_API_BASE_URL}/users/me`, () =>
        HttpResponse.json(
          {
            type: "urn:drivesense:problem:unauthorized",
            title: "Unauthorized",
            status: 401,
            detail: "Missing or invalid access token.",
          },
          {
            status: 401,
            headers: { "Content-Type": "application/problem+json" },
          },
        ),
      ),
    )

    renderWithProviders(<CurrentUserError />)

    expect(await screen.findByText("401: Unauthorized")).toBeInTheDocument()
  })

  it("renders toast feedback through the shared providers", async () => {
    const user = userEvent.setup()
    renderWithProviders(<ToastTrigger />)

    await user.click(
      screen.getByRole("button", { name: "Pokaż powiadomienie" }),
    )

    expect(await screen.findByText("Zapisano")).toBeInTheDocument()
    expect(screen.getByText("Zmiany zostały zapisane.")).toBeInTheDocument()
  })
})
