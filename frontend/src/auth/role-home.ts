import type { UserRole } from "@/api/generated/model"

export const ROLE_HOME_PATHS = {
  driver: "/driver",
  mechanic: "/mechanic",
  admin: "/admin",
} as const satisfies Record<UserRole, string>

export function getRoleHomePath(role: UserRole): string {
  return ROLE_HOME_PATHS[role] ?? "/login"
}
