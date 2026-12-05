import { createBrowserRouter } from "react-router"

import { AdminHomePage } from "./pages/AdminHomePage"
import { DriverHomePage } from "./pages/DriverHomePage"
import { HomePage } from "./pages/HomePage"
import { LoginPage } from "./pages/LoginPage"
import { MechanicHomePage } from "./pages/MechanicHomePage"
import { NotFoundPage } from "./pages/NotFoundPage"
import { RoleLayout } from "./pages/RoleLayout"

export const router = createBrowserRouter([
  { path: "/", Component: HomePage },
  { path: "/login", Component: LoginPage },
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
  { path: "*", Component: NotFoundPage },
])
