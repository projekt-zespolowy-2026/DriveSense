import { createBrowserRouter, type RouteObject } from "react-router"

import { RedirectIfAuthenticated } from "./auth/RedirectIfAuthenticated"
import { RequireAuth } from "./auth/RequireAuth"
import { RequireRole } from "./auth/RequireRole"
import { RoleHomeRedirect } from "./auth/RoleHomeRedirect"
import { AdminHomePage } from "./pages/AdminHomePage"
import { DriverHomePage } from "./pages/DriverHomePage"
import { LoginPage } from "./pages/LoginPage"
import { MechanicHomePage } from "./pages/MechanicHomePage"
import { NotFoundPage } from "./pages/NotFoundPage"
import { RoleLayout } from "./pages/RoleLayout"
import { RootLayout } from "./pages/RootLayout"

export const routes: RouteObject[] = [
  {
    path: "/login",
    element: (
      <RedirectIfAuthenticated>
        <LoginPage />
      </RedirectIfAuthenticated>
    ),
  },
  { path: "/", Component: RoleHomeRedirect },
  {
    Component: RequireAuth,
    children: [
      {
        path: "/driver",
        element: (
          <RequireRole role="driver">
            <RootLayout />
          </RequireRole>
        ),
        children: [
          {
            Component: RoleLayout,
            children: [{ index: true, Component: DriverHomePage }],
          },
        ],
      },
      {
        path: "/mechanic",
        element: (
          <RequireRole role="mechanic">
            <RootLayout />
          </RequireRole>
        ),
        children: [
          {
            Component: RoleLayout,
            children: [{ index: true, Component: MechanicHomePage }],
          },
        ],
      },
      {
        path: "/admin",
        element: (
          <RequireRole role="admin">
            <RootLayout />
          </RequireRole>
        ),
        children: [
          {
            Component: RoleLayout,
            children: [{ index: true, Component: AdminHomePage }],
          },
        ],
      },
    ],
  },
  { path: "*", Component: NotFoundPage },
]

export const router = createBrowserRouter(routes)
