import { useQuery } from "@tanstack/react-query"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { createApiClient } from "@/api/client"
import { toast } from "@/components/ui/toast"
import { renderWithProviders } from "./render"
import { TEST_API_BASE_URL, testUser } from "./mocks/handlers"

const testClient = createApiClient({ baseUrl: TEST_API_BASE_URL })

function CurrentUser() {
  const { data, isPending, isError } = useQuery({
    queryKey: ["users", "me"],
    queryFn: async () => {
      const { data: user } = await testClient.GET("/users/me")
      if (!user) {
        throw new Error("Expected user data")
      }
      return user
    },
  })

  if (isPending) {
    return <p>Ładowanie…</p>
  }

  if (isError) {
    return <p>Nie udało się pobrać użytkownika</p>
  }

  return <p>{data.email}</p>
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
  it("renders through a fresh QueryClient with an MSW-backed query", async () => {
    const first = renderWithProviders(<CurrentUser />)

    expect(screen.getByText("Ładowanie…")).toBeInTheDocument()
    expect(await screen.findByText(testUser.email)).toBeInTheDocument()
    expect(first.queryClient.getDefaultOptions().queries?.retry).toBe(false)

    const second = renderWithProviders(<CurrentUser />)

    expect(second.queryClient).not.toBe(first.queryClient)
    expect(await screen.findByText(testUser.email)).toBeInTheDocument()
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
