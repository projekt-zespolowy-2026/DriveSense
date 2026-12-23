# DriveSense Backend

API w FastAPI + PostgreSQL. Ten plik mówi, jak uruchomić backend z danymi demo i jak korzystać z niego we frontendzie. Nie trzeba znać Pythona, wystarczy włączony Docker Desktop.

Dokładny opis pól każdego endpointu jest w kontrakcie [`docs/api/openapi.yaml`](../docs/api/openapi.yaml). Najwygodniej przeglądać go w Swaggerze: po uruchomieniu API otwórz <http://localhost:8000/contract>.

## Szybki start

Wszystkie komendy uruchamiaj z katalogu głównego repozytorium.

1. Skopiuj konfigurację (tylko za pierwszym razem):

   ```bash
   cp .env.example .env
   ```

2. Uzupełnij `.env`:
   - `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`: dowolne, ale tylko z liter i cyfr. Te same wartości wpisz w `DATABASE_URL` (host `postgres` zostaw bez zmian). Ustaw je przed pierwszym uruchomieniem, bo baza zapamiętuje je przy tworzeniu,
   - `JWT_SECRET`: dowolny losowy ciąg, co najmniej 32 znaki, inaczej API nie wystartuje,
   - `SEED_DRIVER_PASSWORD`, `SEED_MECHANIC_PASSWORD`, `SEED_ADMIN_PASSWORD`: hasła kont demo, 12-128 znaków. Przykładowe są celowo za krótkie i seed je odrzuci,
   - `COOKIE_SECURE=false` zostaw bez zmian.

   Wartość ze znakiem `$` lub `#` wpisz w apostrofach, np. `'moje$dlugie-haslo'`, bo inaczej Docker Compose może ją uciąć.

3. Uruchom API i bazę, utwórz tabele i wgraj dane demo:

   ```bash
   docker compose up -d --build
   docker compose exec api alembic upgrade head
   docker compose exec api python -m app.db.seed
   ```

4. Sprawdź, czy działa: <http://localhost:8000/health> zwraca `{"status":"ok"}`. Gotowość bazy po migracji sprawdzisz przez `GET /ready` (200 lub 503). Potem wypróbuj API w Swaggerze:
   - <http://localhost:8000/contract> pokazuje cały plan API, także to, czego backend [jeszcze nie ma](#czego-jeszcze-nie-ma),
   - <http://localhost:8000/docs> pokazuje tylko to, co już działa.

   W obu najpierw wykonaj `POST /auth/login` („Try it out”), skopiuj `access_token`, kliknij „Authorize” i wklej go w polu `BearerAuth`.

Na co dzień wystarczy `docker compose up -d`. Po pobraniu zmian z `main` dopisz do `.env` nowe zmienne z `.env.example` i powtórz krok 3.

## Konta i dane demo

| Konto | Hasło z `.env` | Co widzi |
| --- | --- | --- |
| `driver@example.com` | `SEED_DRIVER_PASSWORD` | tylko swój pojazd i jego trasy |
| `mechanic@example.com` | `SEED_MECHANIC_PASSWORD` | wszystkie pojazdy i trasy |
| `admin@example.com` | `SEED_ADMIN_PASSWORD` | wszystko, także urządzenia |

Seed dodaje też pojazd kierowcy, urządzenie `ESP32`, katalog kodów DTC i dwie trasy po 300 próbek: zdrową oraz z usterką `P0115` ([opis tras](../data/trips/README.md)).

## Jak połączyć frontend

W katalogu `frontend/` uruchom `npm ci` (za pierwszym razem), a potem `npm run dev`. Panel jest na <http://localhost:5173>. Vite przekazuje zapytania `/api` na `localhost:8000`, więc używaj adresów względnych, np. `/api/v1/trips`. Backend nie ma włączonego CORS, dlatego wywołanie `http://localhost:8000` wprost z kodu strony przeglądarka zablokuje.

Hooki i typy są wygenerowane z kontraktu w `frontend/src/api/generated` (opis w [frontend/README.md](../frontend/README.md)). Po zalogowaniu same dodają nagłówek `Authorization` i odświeżają sesję.

Wyjątek: wygenerowane `importTrip` zamienia CSV na tekst JSON i nie ustawia `Content-Type`, więc backend odrzuci taki plik. Trasę z pliku wyślij przez `apiFetch` z `frontend/src/api/mutator.ts`: plik jako `body` i nagłówek `Content-Type: text/csv` albo `application/json`.

Obie ścieżki zapisu tras akceptują różnicę do 5 sekund między ostatnią próbką a czasem trwania trasy.

### Logowanie

1. `POST /api/v1/auth/login` z `{"email": "...", "password": "..."}` zwraca `access_token`. Backend ustawia też ciasteczko `refresh_token`, którego JavaScript nie widzi.
2. Do każdego następnego zapytania dodaj nagłówek `Authorization: Bearer <access_token>`.
3. `GET /api/v1/users/me` zwraca zalogowanego użytkownika i jego rolę: `driver`, `mechanic` albo `admin`.
4. `access_token` działa 15 minut. Gdy zapytanie spoza `/auth/` zwróci 401, wywołaj `POST /api/v1/auth/refresh` (bez treści, ciasteczko wyśle się samo) i powtórz je **raz** z nowym tokenem. Tak samo odzyskasz sesję po odświeżeniu strony.
5. Jeśli `refresh` też zwróci 401, pokaż ekran logowania. Sesja trwa najwyżej 7 dni od zalogowania.
6. `POST /api/v1/auth/logout` usuwa ciasteczko. `access_token` usuń z pamięci aplikacji sam.

### Co już działa

Adresy zaczynają się od `/api/v1`.

| Endpoint | Kto | Uwagi |
| --- | --- | --- |
| `POST /auth/login`, `/auth/refresh`, `/auth/logout` | każdy | bez nagłówka `Authorization` |
| `GET /users/me` | zalogowany | |
| `GET /users`, `GET /users/{id}` | admin | |
| `POST /users` | admin | zakłada konto z rolą; hasło ma 12–128 znaków; zajęty e-mail to 409 |
| `PATCH /users/{id}` | admin | zmienia rolę lub status; zmiana własnej roli lub statusu to 422 |
| `GET /vehicles`, `GET /vehicles/{id}` | zalogowany | kierowca widzi tylko swoje |
| `POST /vehicles`, `PATCH /vehicles/{id}` | admin | |
| `GET /devices`, `GET /devices/{id}`, `POST /devices`, `PATCH /devices/{id}` | admin | `{id}` to liczba z pola `id`, nie `device_id`; `POST /devices` zwraca też `token`, widoczny tylko w tej odpowiedzi |
| `POST /devices/{id}/token` | admin | nowy token urządzenia, widoczny tylko w tej odpowiedzi |
| `GET /trips`, `GET /trips/{id}` | zalogowany | od najnowszej; filtr `?vehicle_id=`; kierowca widzi tylko swoje |
| `GET /trips/{id}/telemetry` | jak trasa | dane do wykresów; `?max_points=100` zwróci najwyżej 100 próbek |
| `GET /dtc`, `GET /dtc/{code}` | zalogowany | filtr `?severity=`; pole `mechanic_advice` dostają tylko mechanik i admin |
| `POST /trips/import` | mechanik, admin | treść pliku jako body, z `Content-Type: application/json` albo `text/csv` (formaty w `data/trips/README.md`); 201 to nowa trasa, 200 to trasa już zapisana, 409 to zapisana trasa o innej treści |
| `POST /trips` | ESP32 | wymaga nagłówka `X-Device-Token`, frontend go nie używa |

Listy przyjmują `?limit=` (domyślnie 50, najwyżej 200) i `?offset=` (najwyżej 1234567), a zwracają `{"total", "limit", "offset", "items"}`. Daty są w UTC.

### Czego jeszcze nie ma

`POST /auth/register` jest w kontrakcie i ma wygenerowany hook, ale backend go nie obsługuje i zwróci 404.

`GET /trips/{id}/health` istnieje, ale zawsze zwraca 404, bo raportów Health Score jeszcze nie liczymy. Pokaż wtedy „brak raportu”, a nie błąd.

### Błędy

Każdy błąd obsłużony przez API ma ten sam kształt:

```json
{
  "status": 422,
  "instance": "/api/v1/auth/login",
  "type": "urn:drivesense:problem:validation",
  "title": "Validation failed",
  "detail": "One or more fields are invalid.",
  "errors": [{ "field": "password", "code": "missing", "message": "Field required" }]
}
```

`errors` jest tylko przy 422 i wskazuje pola formularza. Nieoczekiwany błąd serwera (500) nie ma tego kształtu.

| Kod | Znaczenie |
| --- | --- |
| 400 | treść zapytania nie jest poprawnym JSON-em, a przy imporcie trasy także poprawnym CSV |
| 401 | zły e-mail lub hasło albo brak ważnego tokenu |
| 403 | ta rola nie ma dostępu, a przy trasach także: urządzenie bez pojazdu albo VIN innego pojazdu |
| 404 | nie istnieje albo należy do innego kierowcy |
| 409 | taki VIN lub `device_id` już jest, a przy trasach: ta sama trasa jest już zapisana z inną treścią (np. ucięta) |
| 415 | tylko import trasy: `Content-Type` inny niż `application/json` i `text/csv` |
| 422 | niepoprawne pola |

## Więcej o seedzie

- Nie uruchamia się sam. Można go wywołać ponownie: dodaje tylko brakujące dane i odświeża katalog DTC.
- Nie zmienia istniejących kont, więc nowe hasło w `.env` nie zadziała dla konta, które już jest w bazie.
- Przy tworzeniu `ESP32` wypisuje token urządzenia. Widać go tylko raz i jest potrzebny tylko do wysyłania tras z ESP32.
- Jeśli `ESP32` było już w bazie bez pojazdu, przypisze mu pojazd demo. Jeśli należy do innego pojazdu, przerwie pracę i niczego nie zapisze.

## Gdy coś nie działa

| Objaw | Co zrobić |
| --- | --- |
| API nie startuje, w logach `jwt_secret` | ustaw `JWT_SECRET` na co najmniej 32 znaki, potem `docker compose up -d` |
| w logach `password authentication failed` | przywróć poprzednie `POSTGRES_*` i `DATABASE_URL` albo zacznij od czystej bazy |
| seed kończy się błędem `seed_..._password` | popraw hasła w `.env`, potem `docker compose up -d` i seed jeszcze raz |
| błąd 500, w logach `relation ... does not exist` | `docker compose exec api alembic upgrade head` |
| 401 przy logowaniu na konto demo | uruchom seed; jeśli konto powstało ze starym hasłem, zacznij od czystej bazy |
| nie wiadomo, co się stało | `docker compose logs api` |

Czysta baza: uruchom poniższą komendę i powtórz krok 3 szybkiego startu. **To kasuje wszystkie lokalne dane:**

```bash
docker compose down -v
```

## Dla osób zmieniających backend

Wymaga Pythona 3.12+:

```bash
cd backend
pip install -e ".[dev]"
python -m pytest -q
ruff check .
ruff format --check .
```

Zwykłe testy używają SQLite w pamięci i nie potrzebują bazy. `tests/test_postgres.py` sprawdza migracje i najważniejsze ścieżki na prawdziwym PostgreSQL. Bez zmiennej `TEST_DATABASE_URL` jest pomijany, a CI uruchamia go zawsze. Lokalnie, w PowerShellu (z katalogu `backend`):

```powershell
docker run -d --rm --name drivesense-test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=drivesense_test -p 127.0.0.1:55432:5432 postgres:18-alpine
$env:TEST_DATABASE_URL = "postgresql+psycopg://postgres:test@127.0.0.1:55432/drivesense_test"
python -m pytest -q tests/test_postgres.py
docker stop drivesense-test
```

Te testy **kasują całą zawartość bazy**, dlatego jej nazwa musi kończyć się na `_test`.

### Testy integracyjne (PZ-150)

Uruchom kontener testowy z przykładu powyżej. Przed jego zatrzymaniem wykonaj w katalogu `backend`:

```powershell
$env:INTEGRATION_DATABASE_URL = $env:TEST_DATABASE_URL
python -m pytest -q tests/integration
```

CI ustawia obie zmienne na tę samą bazę PostgreSQL i uruchamia testy integracyjne razem z testami migracji.
Lokalnie bez `INTEGRATION_DATABASE_URL` pytest pomija testy integracyjne.
Użyj PostgreSQL z nazwą bazy zakończoną na `_test` i uprawnieniami do tworzenia schematów.
Każdy test dostaje własny schemat z tabelami modeli. Po teście usuwany jest cały ten schemat,
również po zatwierdzeniu zmian przez API.

- `session` i `client` korzystają z tego samego schematu. Każde żądanie ma własną sesję.
- `make_user("driver")` tworzy i zapisuje użytkownika. Możesz podać inną rolę,
  `status="disabled"`, adres `email` lub hasło `password`.
- `headers = login(user)` loguje przez API i zwraca nagłówek Bearer do użycia jako
  `headers=headers`. Klient zachowuje ciasteczko odświeżania ostatnio zalogowanego konta.
  Jeśli zmienisz hasło przy tworzeniu konta, przekaż je również do `login`.
