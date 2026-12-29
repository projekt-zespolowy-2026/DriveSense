import { Link } from "react-router"

import { PlaceholderSection } from "@/components/PlaceholderSection"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { cn } from "@/lib/utils"

const SECTIONS = ["Urządzenia", "Tokeny urządzeń", "Przypisania"]

export function AdminHomePage() {
  return (
    <>
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
            Administrator
          </h1>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
            Administrator zarządza użytkownikami, pojazdami, urządzeniami,
            tokenami urządzeń i przypisaniami oraz może importować trasy z
            plików.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin/import"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "w-fit",
            )}
          >
            Importuj trasę z pliku
          </Link>
        </div>
      </header>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Użytkownicy</CardTitle>
          </CardHeader>
          <CardContent>
            <Link
              to="/admin/users"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "w-fit",
              )}
            >
              Zarządzaj użytkownikami
            </Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Pojazdy</CardTitle>
          </CardHeader>
          <CardContent>
            <Link
              to="/admin/vehicles"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "w-fit",
              )}
            >
              Zarządzaj pojazdami
            </Link>
          </CardContent>
        </Card>
        {SECTIONS.map((title) => (
          <PlaceholderSection key={title} title={title} />
        ))}
      </div>
    </>
  )
}
