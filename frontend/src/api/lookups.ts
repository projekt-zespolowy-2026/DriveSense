import { useQuery } from "@tanstack/react-query"

import { listUsers } from "@/api/generated"
import type { User } from "@/api/generated/model"

const LOOKUP_PAGE_LIMIT = 200

async function fetchAllUsers(): Promise<User[]> {
  const users: User[] = []
  let offset = 0

  for (;;) {
    const page = await listUsers({ limit: LOOKUP_PAGE_LIMIT, offset })
    users.push(...page.items)
    offset += page.items.length
    if (page.items.length === 0 || offset >= page.total) {
      return users
    }
  }
}

export function useAllUsers() {
  return useQuery({
    queryKey: ["/api/v1/users", "all"],
    queryFn: fetchAllUsers,
  })
}
