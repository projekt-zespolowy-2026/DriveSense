import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useSearchParams } from "react-router"

import { useListUsers } from "@/api/generated"
import type { User } from "@/api/generated/model"
import { useAuth } from "@/auth/auth-context"
import { getRoleLabel } from "@/auth/navigation"
import { RetryableAlert } from "@/components/RetryableAlert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { USER_STATUS_LABELS, USERS_PAGE_SIZE } from "@/lib/user-format"

import { CreateUserDialog } from "./create-user-dialog"
import { EditUserDialog } from "./edit-user-dialog"

const POSITIVE_INTEGER_PATTERN = /^[1-9]\d*$/

function parsePositiveInteger(value: string | null): number | undefined {
  if (!value || !POSITIVE_INTEGER_PATTERN.test(value)) {
    return undefined
  }

  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) {
    return undefined
  }

  return parsed
}

function AdminUsersSkeleton() {
  return (
    <Card>
      <CardContent>
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col gap-4"
        >
          <span className="sr-only">Wczytywanie listy użytkowników…</span>
          {Array.from({ length: 5 }, (_, index) => (
            <div
              key={index}
              aria-hidden="true"
              className="grid grid-cols-2 gap-4 sm:grid-cols-[2fr_1fr_1fr_auto]"
            >
              <Skeleton className="h-5 w-48 max-w-full" />
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-5 w-16" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export function AdminUsersPage() {
  const queryClient = useQueryClient()
  const { user: currentUser } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [createOpen, setCreateOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<User | null>(null)
  const page = parsePositiveInteger(searchParams.get("page")) ?? 1
  const offset = (page - 1) * USERS_PAGE_SIZE

  const usersQuery = useListUsers({
    limit: USERS_PAGE_SIZE,
    offset,
  })

  function refreshUsers() {
    void queryClient.invalidateQueries({ queryKey: ["/api/v1/users"] })
  }

  function updatePage(nextPage: number) {
    const next = new URLSearchParams(searchParams)
    if (nextPage <= 1) {
      next.delete("page")
    } else {
      next.set("page", String(nextPage))
    }
    setSearchParams(next)
  }

  function handleUserCreated() {
    const currentTotal = usersQuery.data?.total ?? 0
    const targetPage = Math.floor(currentTotal / USERS_PAGE_SIZE) + 1
    refreshUsers()
    setCreateOpen(false)
    updatePage(targetPage)
  }

  function handleUserUpdated() {
    refreshUsers()
    setEditingUser(null)
  }

  function renderUsersBody() {
    if (usersQuery.isPending) {
      return <AdminUsersSkeleton />
    }

    if (usersQuery.isError) {
      return (
        <RetryableAlert
          title="Nie udało się wczytać użytkowników"
          description="Wystąpił problem z pobraniem listy użytkowników. Spróbuj ponownie."
          isFetching={usersQuery.isFetching}
          onRetry={() => {
            void usersQuery.refetch()
          }}
        />
      )
    }

    const data = usersQuery.data
    const items = data?.items ?? []
    const total = data?.total ?? 0
    const limit =
      data && data.limit > 0 ? data.limit : USERS_PAGE_SIZE
    const responseOffset = Math.max(0, data?.offset ?? offset)
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const currentPage = Math.floor(responseOffset / limit) + 1
    const isOutOfRange =
      items.length === 0 && total > 0 && responseOffset >= total

    if (items.length === 0) {
      if (isOutOfRange) {
        const availablePages =
          totalPages === 1 ? "1" : `1–${totalPages}`
        return (
          <Card>
            <CardHeader>
              <CardTitle>Brak użytkowników na tej stronie</CardTitle>
              <CardDescription>
                Strona {page} wykracza poza dostępny zakres (dostępne strony:{" "}
                {availablePages}).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => updatePage(1)}
              >
                Przejdź do pierwszej strony
              </Button>
            </CardContent>
          </Card>
        )
      }

      return (
        <Card>
          <CardHeader>
            <CardTitle>Brak użytkowników</CardTitle>
            <CardDescription>
              Nie znaleziono żadnych użytkowników do wyświetlenia.
            </CardDescription>
          </CardHeader>
        </Card>
      )
    }

    const rangeStart = responseOffset + 1
    const rangeEnd = responseOffset + items.length
    const hasPrevious = responseOffset > 0
    const hasNext = responseOffset + limit < total

    return (
      <>
        <Card>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>E-mail</TableHead>
                  <TableHead>Rola</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Akcje</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((user) => {
                  const isSelf = currentUser?.id === user.id
                  return (
                    <TableRow key={user.id}>
                      <TableCell className="whitespace-normal break-all">
                        {user.email}
                      </TableCell>
                      <TableCell>{getRoleLabel(user.role)}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            user.status === "active" ? "default" : "secondary"
                          }
                        >
                          {USER_STATUS_LABELS[user.status]}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {isSelf ? (
                          <div className="flex flex-col items-end gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              disabled
                              aria-label={`Edytuj użytkownika ${user.email}`}
                              aria-describedby={`own-account-hint-${user.id}`}
                            >
                              Edytuj
                            </Button>
                            <span
                              id={`own-account-hint-${user.id}`}
                              className="text-xs whitespace-nowrap text-muted-foreground"
                            >
                              Nie możesz edytować własnego konta
                            </span>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            aria-label={`Edytuj użytkownika ${user.email}`}
                            onClick={() => setEditingUser(user)}
                          >
                            Edytuj
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1 text-sm text-muted-foreground sm:flex-row sm:gap-4">
            <span>
              Wyświetlane {rangeStart}–{rangeEnd} z {total}
            </span>
            <span>
              Strona {currentPage} z {totalPages}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasPrevious}
              onClick={() => updatePage(currentPage - 1)}
            >
              Poprzednia
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasNext}
              onClick={() => updatePage(currentPage + 1)}
            >
              Następna
            </Button>
          </div>
        </div>
      </>
    )
  }

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
            Użytkownicy
          </h1>
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            Przeglądaj konta użytkowników, twórz nowe konta oraz zarządzaj
            rolami i statusami.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          className="w-fit"
          onClick={() => setCreateOpen(true)}
        >
          Dodaj użytkownika
        </Button>
      </header>

      {renderUsersBody()}

      <CreateUserDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={handleUserCreated}
      />

      {editingUser && (
        <EditUserDialog
          key={editingUser.id}
          user={editingUser}
          onClose={() => setEditingUser(null)}
          onUpdated={handleUserUpdated}
          onRefreshList={refreshUsers}
        />
      )}
    </section>
  )
}
