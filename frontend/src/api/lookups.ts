import { useQuery } from "@tanstack/react-query"

import { listUsers, listVehicles } from "@/api/generated"
import type { User, Vehicle } from "@/api/generated/model"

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

async function fetchAllVehicles(): Promise<Vehicle[]> {
  const vehicles: Vehicle[] = []
  let offset = 0

  for (;;) {
    const page = await listVehicles({ limit: LOOKUP_PAGE_LIMIT, offset })
    vehicles.push(...page.items)
    offset += page.items.length
    if (page.items.length === 0 || offset >= page.total) {
      return vehicles
    }
  }
}

export function useAllVehicles() {
  return useQuery({
    queryKey: ["/api/v1/vehicles", "all"],
    queryFn: fetchAllVehicles,
  })
}
