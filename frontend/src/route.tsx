import { createBrowserRouter, type RouteObject } from "react-router"

import { RedirectIfAuthenticated } from "./auth/RedirectIfAuthenticated"
import { RequireAuth } from "./auth/RequireAuth"
import { RequireRole } from "./auth/RequireRole"
import { RoleHomeRedirect } from "./auth/RoleHomeRedirect"
import { AdminDevicesPage } from "./pages/AdminDevicesPage"
import { AdminHomePage } from "./pages/AdminHomePage"
import { AdminUsersPage } from "./pages/AdminUsersPage"
import { AdminVehiclesPage } from "./pages/AdminVehiclesPage"
import { DriverHomePage } from "./pages/DriverHomePage"
import { DtcCatalogPage } from "./pages/DtcCatalogPage"
import { DtcDetailsPage } from "./pages/DtcDetailsPage"
import { LoginPage } from "./pages/LoginPage"
import { MechanicHomePage } from "./pages/MechanicHomePage"
import { NotFoundPage } from "./pages/NotFoundPage"
import { RootLayout } from "./pages/RootLayout"
import { TripDetailsPage } from "./pages/TripDetailsPage"
import { TripImportPage } from "./pages/TripImportPage"
import { TripsPage } from "./pages/TripsPage"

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
          { index: true, Component: DriverHomePage },
          { path: "trips", element: <TripsPage role="driver" /> },
          {
            path: "trips/:tripId",
            element: <TripDetailsPage role="driver" />,
          },
          { path: "dtc/:code", element: <DtcDetailsPage role="driver" /> },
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
          { index: true, Component: MechanicHomePage },
          { path: "trips", element: <TripsPage role="mechanic" /> },
          {
            path: "trips/:tripId",
            element: <TripDetailsPage role="mechanic" />,
          },
          { path: "dtc", Component: DtcCatalogPage },
          { path: "dtc/:code", element: <DtcDetailsPage role="mechanic" /> },
          { path: "import", element: <TripImportPage role="mechanic" /> },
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
          { index: true, Component: AdminHomePage },
          { path: "users", Component: AdminUsersPage },
          { path: "vehicles", Component: AdminVehiclesPage },
          { path: "devices", Component: AdminDevicesPage },
          { path: "import", element: <TripImportPage role="admin" /> },
          {
            path: "trips/:tripId",
            element: <TripDetailsPage role="admin" />,
          },
        ],
      },
    ],
  },
  { path: "*", Component: NotFoundPage },
]

export const router = createBrowserRouter(routes)
