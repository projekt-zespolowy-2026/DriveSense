import { PlaceholderSection } from "@/components/PlaceholderSection"

const SECTIONS = [
  "Użytkownicy",
  "Pojazdy",
  "Urządzenia",
  "Tokeny urządzeń",
  "Przypisania",
]

export function AdminHomePage() {
  return (
    <>
      <h1 className="font-heading text-2xl font-semibold tracking-wider uppercase">
        Administrator
      </h1>
      <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
        Administrator zarządza użytkownikami, pojazdami, urządzeniami, tokenami
        urządzeń i przypisaniami.
      </p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((title) => (
          <PlaceholderSection key={title} title={title} />
        ))}
      </div>
    </>
  )
}
