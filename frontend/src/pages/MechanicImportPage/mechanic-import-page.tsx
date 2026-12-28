import { Link } from "react-router"

import { getRoleHomePath } from "@/auth/role-home"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { cn } from "@/lib/utils"

export function MechanicImportPage() {
  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link
          to={getRoleHomePath("mechanic")}
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "w-fit",
          )}
        >
          Wróć do panelu mechanika
        </Link>
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
            Importer tras
          </h1>
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            Miejsce na import tras z plików JSON i CSV z dysku.
          </p>
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Importer w przygotowaniu</CardTitle>
          <CardDescription>
            Wgrywanie plików JSON i CSV pojawi się wkrótce. W międzyczasie
            możesz przeglądać istniejące trasy.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            to="/mechanic/trips"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "w-fit",
            )}
          >
            Przejdź do listy tras
          </Link>
        </CardContent>
      </Card>
    </section>
  )
}
