import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider } from "react-router"

import "./index.css"
import { AuthProvider } from "@/auth/AuthProvider"
import { Toaster } from "@/components/ui/toast"
import { createQueryClient } from "@/lib/query-client"
import { ThemeProvider } from "@/theme/ThemeProvider"
import { router } from "./route"

const queryClient = createQueryClient()

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <Toaster>
            <RouterProvider router={router} />
          </Toaster>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
)
