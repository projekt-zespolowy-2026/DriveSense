import { ChevronDown, LogOut, Menu, UserRound } from "lucide-react"
import { useRef, useState } from "react"
import { Link, NavLink, Outlet, useNavigate } from "react-router"

import { useAuth } from "@/auth/auth-context"
import {
  getRoleLabel,
  getRoleNavigation,
  type RoleNavigationItem,
} from "@/auth/navigation"
import { getRoleHomePath } from "@/auth/role-home"
import { ThemeToggle } from "@/components/ThemeToggle"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { toast } from "@/components/ui/toast"
import { cn } from "@/lib/utils"

function desktopNavLinkClassName({ isActive }: { isActive: boolean }) {
  return cn(
    "inline-flex items-center rounded-sm px-3 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
    isActive
      ? "text-foreground underline underline-offset-4"
      : "text-muted-foreground hover:text-foreground",
  )
}

function mobileNavLinkClassName({ isActive }: { isActive: boolean }) {
  return cn(
    "flex w-full items-center rounded-sm px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
    isActive
      ? "bg-muted text-foreground"
      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
  )
}

interface RoleNavigationLinksProps {
  items: readonly RoleNavigationItem[]
  className?: string
  linkClassName: (props: { isActive: boolean }) => string
  onNavigate?: () => void
}

function RoleNavigationLinks({
  items,
  className,
  linkClassName,
  onNavigate,
}: RoleNavigationLinksProps) {
  return (
    <nav aria-label="Nawigacja główna" className={className}>
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={linkClassName}
          onClick={onNavigate}
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  )
}

function showLogoutErrorToast() {
  toast.add({
    title: "Nie udało się wylogować na serwerze",
    description: "Sesja lokalna została wyczyszczona.",
    type: "error",
  })
}

export function RootLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const logoutInFlightRef = useRef(false)

  if (!user) {
    return null
  }

  const roleLabel = getRoleLabel(user.role)
  const roleHomePath = getRoleHomePath(user.role)
  const navItems = getRoleNavigation(user.role)

  async function handleLogout() {
    if (logoutInFlightRef.current) {
      return
    }

    logoutInFlightRef.current = true
    setIsLoggingOut(true)

    try {
      const result = await logout()
      if (!result.ok) {
        showLogoutErrorToast()
      }
    } catch {
      showLogoutErrorToast()
    } finally {
      logoutInFlightRef.current = false
      setIsLoggingOut(false)
      setMenuOpen(false)
      setMobileOpen(false)
      navigate("/login", { replace: true })
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Przejdź do treści
      </a>
      <header className="sticky top-0 z-40 border-b bg-background">
        <div className="mx-auto flex h-14 w-full max-w-screen-lg items-center justify-between gap-4 px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <Link
              to={roleHomePath}
              className="text-sm font-bold tracking-widest uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
            >
              DriveSense
            </Link>
            <RoleNavigationLinks
              items={navItems}
              className="hidden items-center gap-1 md:flex"
              linkClassName={desktopNavLinkClassName}
            />
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <div className="hidden md:block">
              <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Menu konta: ${user.email} (${roleLabel})`}
                      aria-busy={isLoggingOut || undefined}
                      disabled={isLoggingOut}
                    />
                  }
                >
                  <UserRound className="size-4" aria-hidden="true" />
                  <span className="flex max-w-52 min-w-0 flex-col items-start text-left leading-tight normal-case tracking-normal">
                    <span className="w-full truncate text-xs font-medium">
                      {user.email}
                    </span>
                    <span className="text-[0.625rem] font-semibold tracking-wider text-muted-foreground uppercase">
                      {roleLabel}
                    </span>
                  </span>
                  <ChevronDown
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuLabel className="flex flex-col gap-0.5">
                    <span className="truncate text-sm font-medium">
                      {user.email}
                    </span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {roleLabel}
                    </span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={isLoggingOut}
                    closeOnClick={false}
                    onClick={() => {
                      void handleLogout()
                    }}
                  >
                    <LogOut aria-hidden="true" />
                    <span>
                      {isLoggingOut ? "Wylogowywanie…" : "Wyloguj"}
                    </span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger
                render={
                  <button
                    type="button"
                    aria-label={mobileOpen ? "Zamknij menu" : "Otwórz menu"}
                    className="inline-flex size-10 items-center justify-center rounded-sm text-foreground transition-colors hover:bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring/30 md:hidden"
                  />
                }
              >
                <Menu className="size-5" aria-hidden="true" />
              </SheetTrigger>
              <SheetContent side="left">
                <SheetHeader className="p-4 pb-2">
                  <SheetTitle>Nawigacja</SheetTitle>
                </SheetHeader>
                <div className="px-4 py-2">
                  <RoleNavigationLinks
                    items={navItems}
                    className="flex flex-col gap-1"
                    linkClassName={mobileNavLinkClassName}
                    onNavigate={() => setMobileOpen(false)}
                  />
                </div>
                <SheetFooter className="mt-auto gap-4 border-t p-4">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-sm font-medium">
                      {user.email}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {roleLabel}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isLoggingOut}
                    aria-busy={isLoggingOut || undefined}
                    className="w-full"
                    onClick={() => {
                      void handleLogout()
                    }}
                  >
                    <LogOut className="size-4" aria-hidden="true" />
                    {isLoggingOut ? "Wylogowywanie…" : "Wyloguj"}
                  </Button>
                </SheetFooter>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>
      <main
        id="content"
        className="mx-auto w-full max-w-screen-lg flex-1 px-4 py-6 md:px-6"
      >
        <Outlet />
      </main>
    </div>
  )
}
