import type { UserStatus } from "@/api/generated/model"

export const USERS_PAGE_SIZE = 20

export const USER_STATUSES = [
  "active",
  "disabled",
] as const satisfies readonly UserStatus[]

export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  active: "Aktywny",
  disabled: "Wyłączony",
}
