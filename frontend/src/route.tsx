import { createBrowserRouter, type RouteObject } from "react-router"

import { RequireAuth } from "./auth/RequireAuth"
import { AdminHomePage } from "./pages/AdminHomePage"
import { DriverHomePage } from "./pages/DriverHomePage"
import { HomePage } from "./pages/HomePage"
import { LoginPage } from "./pages/LoginPage"
import { MechanicHomePage } from "./pages/MechanicHomePage"
import { NotFoundPage } from "./pages/NotFoundPage"
import { RoleLayout } from "./pages/RoleLayout"
import { RootLayout } from "./pages/RootLayout"

export const routes: RouteObject[] = [
  { path: "/login", Component: LoginPage },
  {
    Component: RootLayout,
    children: [
      { path: "/", Component: HomePage },
      {
        Component: RequireAuth,
        children: [
          {
            path: "/driver",
            Component: RoleLayout,
            children: [{ index: true, Component: DriverHomePage }],
          },
          {
            path: "/mechanic",
            Component: RoleLayout,
            children: [{ index: true, Component: MechanicHomePage }],
          },
          {
            path: "/admin",
            Component: RoleLayout,
            children: [{ index: true, Component: AdminHomePage }],
          },
        ],
      },
      { path: "*", Component: NotFoundPage },
    ],
  },
]

export const router = createBrowserRouter(routes)
