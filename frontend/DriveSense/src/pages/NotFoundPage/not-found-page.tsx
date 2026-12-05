import { Link } from "react-router"

export function NotFoundPage() {
  return (
    <main>
      <p>Nie znaleziono strony.</p>
      <Link to="/">Wróć na stronę startową</Link>
    </main>
  )
}
