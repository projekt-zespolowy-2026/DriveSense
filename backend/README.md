# DriveSense Backend

API w FastAPI + PostgreSQL. Uruchomienie całego środowiska: [docs/PLAN.md](../docs/PLAN.md), sekcja „Środowisko lokalne”.

## Dane demo (seed)

Seed wypełnia bazę danymi do pokazu: trzy konta, pojazd, urządzenie `ESP32`, katalog kodów DTC i obie trasy z [`data/trips`](../data/trips/README.md). Nie uruchamia się sam, trzeba go wywołać po migracjach.

1. Ustaw w `.env` hasła kont demo (12-128 znaków, opis w `.env.example`): `SEED_DRIVER_PASSWORD`, `SEED_MECHANIC_PASSWORD`, `SEED_ADMIN_PASSWORD`. Przykładowe hasła są celowo za krótkie i seed je odrzuci. Hasło ze znakiem `$` wpisz w apostrofach, np. `'moje$dlugie-haslo'`, bo inaczej Docker Compose może je uciąć.

2. Z katalogu głównego repozytorium uruchom:

   ```bash
   docker compose up -d --build
   docker compose exec api alembic upgrade head
   docker compose exec api python -m app.db.seed
   ```

3. Zapisz token urządzenia z ostatniej linii. Pokazuje się tylko raz, bo w bazie jest sam jego hash. Nowy token wydaje admin: `POST /api/v1/devices/{id}/token`.

| Konto | Rola |
| --- | --- |
| `driver@example.com` | kierowca, właściciel pojazdu demo |
| `mechanic@example.com` | mechanik |
| `admin@example.com` | administrator |

Seed można uruchomić ponownie: dodaje tylko brakujące dane i odświeża katalog DTC. Jeśli `ESP32` było już w bazie bez pojazdu, przypisze mu pojazd demo, a jeśli należy do innego pojazdu, przerwie pracę i niczego nie zapisze. Nie zmienia istniejących kont, więc nowe hasło w `.env` nie zadziała dla konta, które już jest w bazie.

Żeby zacząć od czystej bazy, usuń ją i powtórz krok 2. **To kasuje wszystkie lokalne dane:**

```bash
docker compose down -v
```
