import { PlaceholderSection } from "@/components/PlaceholderSection"

const SECTIONS = [
  "Pojazdy w serwisie",
  "Trasy",
  "Kody DTC (pełne)",
  "Wykresy PID",
  "Podpowiedzi diagnostyczne",
  "Zlecenie analizy",
]

export function MechanicHomePage() {
  return (
    <>
      <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
        Mechanik
      </h1>
      <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
        Mechanik przegląda wszystkie trasy i pojazdy w serwisie, pełne kody
        DTC, wykresy PID i podpowiedzi diagnostyczne; może zlecać analizę.
      </p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((title) => (
          <PlaceholderSection key={title} title={title} />
        ))}
      </div>
    </>
  )
}
