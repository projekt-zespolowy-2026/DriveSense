import type { UserRole } from "@/api/generated/model"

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
  ],
  mechanic: [
    {
      to: ROLE_HOME_PATHS.mechanic,
      label: "Panel mechanika",
      end: true,
    },
  ],
  admin: [
    {
      to: ROLE_HOME_PATHS.admin,
      label: "Panel administratora",
      end: true,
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
