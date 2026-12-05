import { Menu } from "lucide-react"
import { useState } from "react"
import { Link, NavLink, Outlet } from "react-router"

import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

const NAV_LINKS = [
  { to: "/", label: "Strona główna" },
  { to: "/driver", label: "Kierowca" },
  { to: "/mechanic", label: "Mechanik" },
  { to: "/admin", label: "Administrator" },
] as const

function navLinkClassName({ isActive }: { isActive: boolean }) {
  return cn(
    "inline-flex items-center rounded-sm px-3 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
    isActive
      ? "text-foreground underline underline-offset-4"
      : "text-muted-foreground hover:text-foreground",
  )
}

export function RootLayout() {
  const [open, setOpen] = useState(false)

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
          <Link
            to="/"
            className="text-sm font-bold tracking-widest uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            DriveSense
          </Link>
          <nav aria-label="Nawigacja główna" className="hidden items-center gap-1 md:flex">
            {NAV_LINKS.map(({ to, label }) => (
              <NavLink key={to} to={to} end={to === "/"} className={navLinkClassName}>
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" render={<Link to="/login" />}>
              Logowanie
            </Button>
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger
                render={
                  <button
                    type="button"
                    aria-label={open ? "Zamknij menu" : "Otwórz menu"}
                    className="inline-flex size-10 items-center justify-center rounded-sm text-foreground transition-colors hover:bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring/30 md:hidden"
                  />
                }
              >
                <Menu className="size-5" aria-hidden="true" />
              </SheetTrigger>
              <SheetContent side="left">
                <SheetHeader>
                  <SheetTitle>Nawigacja</SheetTitle>
                </SheetHeader>
                <nav
                  aria-label="Nawigacja główna"
                  onClick={() => setOpen(false)}
                  className="flex flex-col gap-1 px-4 pb-6"
                >
                  {NAV_LINKS.map(({ to, label }) => (
                    <NavLink key={to} to={to} end={to === "/"} className={navLinkClassName}>
                      {label}
                    </NavLink>
                  ))}
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>
      <main id="content" className="mx-auto w-full max-w-screen-lg flex-1 px-4 py-6 md:px-6">
        <Outlet />
      </main>
    </div>
  )
}
