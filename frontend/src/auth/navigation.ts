import type { UserRole } from "@/api/generated/model"
import { getRoleTripsPath } from "@/lib/trip-format"

import { ROLE_HOME_PATHS } from "./role-home"

export interface RoleNavigationItem {
  to: string
  label: string
  end?: boolean
}

export const ROLE_LABELS = {
  driver: "Kierowca",
  mechanic: "Mechanik",
  admin: "Administrator",
} as const satisfies Record<UserRole, string>

export const ROLE_NAVIGATION = {
  driver: [
    {
      to: ROLE_HOME_PATHS.driver,
      label: "Panel kierowcy",
      end: true,
    },
    {
      to: getRoleTripsPath("driver"),
      label: "Trasy",
    },
  ],
  mechanic: [
    {
      to: ROLE_HOME_PATHS.mechanic,
      label: "Panel mechanika",
      end: true,
    },
    {
      to: getRoleTripsPath("mechanic"),
      label: "Trasy",
    },
    {
      to: "/mechanic/dtc",
      label: "Katalog DTC",
    },
  ],
  admin: [
    {
      to: ROLE_HOME_PATHS.admin,
      label: "Panel administratora",
      end: true,
    },
    {
      to: "/admin/users",
      label: "Użytkownicy",
    },
    {
      to: "/admin/vehicles",
      label: "Pojazdy",
    },
    {
      to: "/admin/devices",
      label: "Urządzenia",
    },
  ],
} as const satisfies Record<UserRole, readonly RoleNavigationItem[]>

export function getRoleLabel(role: UserRole): string {
  return ROLE_LABELS[role]
}

export function getRoleNavigation(
  role: UserRole,
): readonly RoleNavigationItem[] {
  return ROLE_NAVIGATION[role]
}
