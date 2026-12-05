import { PlaceholderSection } from "@/components/PlaceholderSection"

const SECTIONS = [
  "Pojazdy",
  "Trasy",
  "Health Score",
  "Ostrzeżenia",
  "Kody DTC (uproszczone)",
]

export function DriverHomePage() {
  return (
    <>
      <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
        Kierowca
      </h1>
      <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
        Kierowca ma dostęp do własnych pojazdów i tras, Health Score, ostrzeżeń
        oraz uproszczonych kodów DTC.
      </p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((title) => (
          <PlaceholderSection key={title} title={title} />
        ))}
      </div>
    </>
  )
}
