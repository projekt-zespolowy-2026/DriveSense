# System Telemetrii i Diagnostyki Pojazdowej (IoT + AI)

Dokument roboczy zespołu (w repozytorium: `docs/PLAN.md`). Zastępuje ogólny `README.md` w zakresie decyzji, kolejności prac i podziału zadań. `README.md` w katalogu głównym pozostaje opisem wizji projektu.

- **Status:** zatwierdzony plan startowy
- **Repozytorium:** monorepo `projekt-zespolowy-2026/projekt-zespolowy`
- **Zarządzanie zadaniami:** Jira, projekt `PZ`, tablica Kanban
- **Zasada nadrzędna:** pracujemy elastycznie, fazami i bramkami demo. Nakłady czasowe są orientacyjne, a kolejność faz może się zmieniać wraz z tempem zespołu.

---

## 1. Cel i zakres

System monitoruje parametry jazdy, diagnozuje usterki silnika (kody DTC) i ocenia stan techniczny pojazdu. Urządzenie ESP32 zbiera dane z OBD-II/CAN, zapisuje je lokalnie (Store & Forward) i po połączeniu z Wi-Fi wysyła trasę na backend. Panel webowy udostępnia dane trzem rolom, a moduł AI liczy Health Score i wykrywa anomalie.

### MVP

- Backend REST API (FastAPI) z bazą PostgreSQL i autoryzacją JWT/RBAC.
- Role: Kierowca, Mechanik, Administrator.
- Przyjmowanie tras z ESP32 (`POST /api/v1/trips`) oraz import plików JSON/CSV z dysku.
- Panel webowy (React + Vite + TypeScript) z wykresami parametrów i historią tras.
- Health Score oraz podstawowa detekcja anomalii.
- Autoryzacja urządzeń tokenami (`X-Device-Token`).

### Poza MVP (backlog Fazy 7)

Kasowanie DTC z panelu, automatyczny VIN, raport PDF, powiadomienia e-mail, import VCDS, tuning modelu.

### Dane testowe

`data/trips/trip_healthy.json` i `data/trips/trip_fault_p0115.json` są **kanonicznymi fixture'ami**. Zawierają poprawne `device_id`, `vin`, `start_time`, `end_time`, `dtc_codes` oraz `telemetry[]` (`t`, `rpm`, `speed`, `coolant_temp`, `load`). Trasa z błędem zawiera `P0115` oraz skoki `coolant_temp: -40 / 125` i służy do testów Health Score i detekcji anomalii.

---

## 2. Decyzje architektoniczne

| Obszar | Decyzja | Uzasadnienie |
| --- | --- | --- |
| Repozytorium | Monorepo z katalogami `backend/`, `frontend/`, `firmware/`, `docs/`, `data/` | Jeden klon, jeden `compose.yaml`, wspólny kontrakt API |
| Workflow GitHub | GitHub Flow: `main` chroniony, gałęzie `feat/<nr>-<slug>`, PR, 1 zatwierdzenie, squash merge | Prosty proces dla 3 osób, czytelna historia |
| Backend | Python 3.12 + FastAPI + SQLAlchemy 2 + Alembic + Pydantic v2 | To samo środowisko co moduł AI |
| Baza danych | PostgreSQL 18 od początku, w kontenerze Docker (pinowany tag, np. `postgres:18-alpine`) | Brak późniejszej migracji z SQLite, środowisko zbliżone do hostingu, dłuższe wsparcie |
| Kontrakt API | OpenAPI 3.1 w `docs/api/openapi.yaml`, prefiks `/api/v1`, błędy RFC 9457 | Kontrakt-first, niezależna praca backendu i frontendu |
| Autoryzacja | JWT (access + refresh), Argon2id, RBAC serwerowy, tokeny urządzeń | Docelowo hosting publiczny, bezpieczeństwo od startu |
| Frontend | Vite + React + TypeScript + Tailwind CSS + shadcn/ui + TanStack Query + Recharts | Zgodne z README, szybki start |
| Środowisko lokalne | Docker Compose: `api` + `postgres`, hot reload, healthchecki | Każdy członek zespołu uruchamia backend lokalnie |
| CI | GitHub Actions: backend `ruff` + `pytest` (także na PostgreSQL), frontend `eslint` + `tsc` + `build` + `vitest` | Bramka PR = lint + build + testy |
| Hosting | Pełna Faza 6: prod obrazy, reverse proxy, HTTPS, CI/CD | Aplikacja ma być docelowo hostowana |
| Dokumentacja | `docs/PLAN.md` po polsku, ADR-lite w `docs/adr/` | Spójność z README i komunikacją zespołu |

### 2.1. Konwencje API

- Prefiks `/api/v1`, odpowiedzi błędów w formacie RFC 9457 (`application/problem+json`).
- Czasy w UTC, ISO 8601. Jednostki: `rpm`, `speed` w km/h, `coolant_temp` w °C, `load` w %.
- Autoryzacja użytkownika: `Authorization: Bearer <jwt>`.
- Autoryzacja urządzenia: `X-Device-Token: <token>`.
- Idempotencja ingestu: unikalny klucz `(device_id, start_time)`; ponowny upload tej samej trasy zwraca `200` z informacją o duplikacie zamiast tworzyć nową. Ta sama para z inną treścią (`end_time`, liczba próbek lub kody DTC) daje `409`, żeby ucięta trasa nie zasłoniła po cichu pełnej.
- Paginacja list: `limit` (domyślnie 50, maks. 200) i `offset`. Downsampling telemetrii: `downsample=<n>` lub `max_points`.

### 2.2. Role i uprawnienia

| Rola | Zakres |
| --- | --- |
| `driver` | Własne pojazdy, historia tras, Health Score, ostrzeżenia, kody DTC w uproszczeniu |
| `mechanic` | Wszystkie trasy i pojazdy w serwisie, pełne DTC, wykresy PID, podpowiedzi diagnostyczne, zlecenie analizy |
| `admin` | Użytkownicy, pojazdy, urządzenia, tokeny urządzeń, przypisania |

RBAC egzekwowany wyłącznie na backendzie. Frontend jedynie ukrywa niedostępne widoki.

### 2.3. Model danych (MVP)

| Encja | Kluczowe pola |
| --- | --- |
| `users` | `id`, `email`, `password_hash`, `role`, `created_at` |
| `vehicles` | `id`, `vin`, `make`, `model`, `year`, `owner_id`, `status` |
| `devices` | `id`, `device_id`, `vehicle_id`, `token_hash`, `status`, `last_seen_at` |
| `trips` | `id`, `device_id`, `vehicle_id`, `vin`, `start_time`, `end_time`, `source`, `created_at` |
| `telemetry_samples` | `id`, `trip_id`, `t`, `rpm`, `speed`, `coolant_temp`, `load` |
| `dtc_catalog` | `code`, `description_pl`, `severity`, `driver_advice`, `mechanic_advice` |
| `trip_dtc` | `trip_id`, `dtc_code` |
| `health_reports` | `id`, `trip_id`, `score`, `penalties` (JSONB), `anomalies` (JSONB), `model_version`, `created_at` |

### 2.4. Health Score v1 (deterministyczny)

Wynik `0–100`, start od 100, kary odejmowane i ograniczane do 0:

- Aktywne DTC krytyczne: `-25` za kod, maks. `-50`.
- Aktywne DTC umiarkowane: `-10` za kod, maks. `-20`.
- Udział próbek z `coolant_temp` poza `[70, 105] °C` przy `rpm > 0`: kara proporcjonalna do udziału, maks. `-20`.
- Nieprawidłowe odczyty czujnika (`coolant_temp <= -40` lub `>= 120`): `-10`.
- Praca silnika dłużej niż 5 minut bez osiągnięcia `70 °C`: `-10`.

Wynik zapisywany razem z listą naliczonych kar (JSONB), aby był weryfikowalny w UI.

### 2.5. Detekcja anomalii

- Model: `IsolationForest` (scikit-learn), cechy: `rpm`, `speed`, `coolant_temp`, `load`.
- Trening: `trip_healthy.json` + publiczny zbiór OBD-II; `contamination` konfigurowalne (start `0.02`).
- Uruchamiany po ingeście, wynik zapisany w `health_reports.anomalies` (indeksy próbek + score).
- Reguła regresyjna: trasa `trip_fault_p0115.json` musi wykryć `P0115` i anomalie temperatury; `trip_healthy.json` nie może generować fałszywych anomalii krytycznych.

---

## 3. Struktura monorepo

```text
.
├── backend/
│   ├── app/
│   │   ├── api/            # routery i zależności
│   │   ├── core/           # config, security, logging
│   │   ├── db/             # session, base, seed
│   │   ├── models/         # SQLAlchemy
│   │   ├── schemas/        # Pydantic
│   │   └── services/       # ingest, health_score, anomalies, dtc
│   ├── alembic/
│   ├── tests/
│   ├── pyproject.toml
│   └── Dockerfile
├── frontend/
│   ├── src/
│   ├── package.json
│   └── Dockerfile          # dodawany w Fazie 6
├── firmware/
│   └── README.md           # placeholder, szkic protokołu
├── docs/
│   ├── PLAN.md
│   ├── api/openapi.yaml
│   └── adr/
├── data/trips/             # fixture'y kanoniczne
├── .github/
│   ├── workflows/ci.yml
│   ├── CODEOWNERS
│   └── pull_request_template.md
├── compose.yaml
├── .env.example
├── CONTRIBUTING.md
└── README.md
```

Zasady:

- `data/trips/` jest read-only dla kodu aplikacji; zmiana fixture'ów wymaga ticketu i aktualizacji testów.
- `docs/api/openapi.yaml` jest źródłem prawdy dla backendu i frontendu.
- Sekrety wyłącznie w `.env` (poza repozytorium); w repo tylko `.env.example`.

---

## 4. Workflow GitHub

### 4.1. Gałęzie

- `main` jest zawsze działający i chroniony.
- Gałąź robocza: `feat/<numer>-<krótki-slug>`, np. `feat/42-trip-ingest`.
- Jedna story lub subtask = jedna gałąź = jeden PR. Bez łączenia niepowiązanych zmian.
- Po merge gałąź jest usuwana.

### 4.2. Commity

Conventional Commits ze scope obszaru:

```text
feat(api): add POST /api/v1/trips ingest
fix(frontend): handle empty telemetry series
docs(contract): add health report schema
chore(infra): add postgres healthcheck
test(ai): cover fault trip anomaly regression
```

Klucz Jiry w treści commita lub w tytule PR: `PZ-42`.

### 4.3. Pull request

- Tytuł: `[PZ-42] Krótki opis`.
- Wymagane: 1 zatwierdzenie, zielone checki `lint` i `build`, brak konfliktów.
- Merge: **squash and merge**, historia liniowa, bez force-push do `main`.
- Szablon PR zawiera: link do ticketu, zakres, sposób testowania, ryzyka, screenshot dla zmian UI.
- Zmiana `docs/api/openapi.yaml`, `compose.yaml` lub `.github/` wymaga review osoby z drugiego obszaru (backend + frontend).

### 4.4. Ochrona `main`

- Brak bezpośrednich pushy.
- Wymagany PR i 1 approval.
- Wymagane status checks: backend lint, frontend lint, frontend build.
- Wymagana aktualna gałąź względem `main` przed merge.

### 4.5. CODEOWNERS

Służy do wyznaczania review, nie do przypisywania pracy.

```text
/backend/              @dawid-lewkowicz
/frontend/             @Jan-Lewandowski
/firmware/             @Darmsztradt
/docs/api/             @dawid-lewkowicz @Jan-Lewandowski
/compose.yaml          @dawid-lewkowicz
/.github/              @dawid-lewkowicz @Jan-Lewandowski
```

Kanoniczna wersja reguł znajduje się w `.github/CODEOWNERS`; powyższy blok jest poglądowy — przy zmianie zasad aktualizuj plik, nie ten fragment.

### 4.6. CI — `.github/workflows/ci.yml`

Uruchamiane na PR i push do `main`:

- Backend: `ruff check`, `ruff format --check`.
- Frontend: `eslint`, `tsc --noEmit`, `vite build`.
- Kontrakt: walidacja `docs/api/openapi.yaml` (check nieblokujący na starcie, wymagany przy zamykaniu Fazy 1).
- Testy: `pytest` (większość na SQLite w pamięci, `test_postgres.py` na PostgreSQL 18 po migracjach) i `vitest`. Włączone 2026-12-15, wcześniej niż planowane zakończenie Faz 2–3, bo błędy ukryte przez SQLite przechodziły niezauważone.

---

## 5. Workflow Jira

- **Projekt:** `PZ`, typ: Kanban (bez sprintów i story points).
- **Kolumny (statusy):** `Do zrobienia → W toku → W trakcie weryfikacji → Gotowe → Wdrożone`.
- **Typy zadań:** Epic (faza), Story (funkcja), Subtask (krok techniczny, 0,5–2 dni), Bug, Task (zadania pomocnicze).
- **Labelki:** `area-backend`, `area-frontend`, `area-firmware`, `area-ai`, `area-infra`, `area-docs`, `phase-1`…`phase-7`, `plan-md`.
- **Brak przypisań na stałe.** Osoba podejmująca zadanie sama przypisuje się w Jirze i przenosi ticket do `W toku`.
- **WIP limit:** maks. 2 zadania `W toku` na osobę.
- **Blokady:** brak osobnego statusu; oznaczaj labelką `blocked` i komentarzem z powodem.
- **Definicja Ready:** jasne kryteria akceptacji, znane zależności, zaktualizowany kontrakt jeśli dotyczy.
- **Definicja Done:** patrz sekcja 8.
- **Integracja z GitHub:** nazwa gałęzi zawiera numer ticketu, a tytuł PR klucz `PZ-…`; merge zamyka ticket.

Mapowanie identyfikatorów w tym dokumencie: `F<faza>-S<nr>` = Story, `F<faza>-S<nr>.<k>` = Subtask. W Jirze otrzymają keys `PZ-<liczba>`.

---

## 6. Praca równoległa bez duplikacji

1. **Kontrakt-first:** każda zmiana API zaczyna się w `docs/api/openapi.yaml`, potem backend, potem frontend.
2. **Obszary zamiast osób:** ticket ma labelkę `area-*`; przypisanie następuje przy podjęciu pracy.
3. **Przed startem:** sprawdź tablicę i `openapi.yaml`, upewnij się, że nie istnieje ticket pokrywający ten sam zakres.
4. **Jedna gałąź = jeden ticket.** Zmiana poza obszarem ticketu wymaga nowego ticketu.
5. **Wspólne pliki** (`docs/api`, `compose.yaml`, `.github`) wymagają review z obu obszarów.
6. **Fixture'y** (`data/trips`) są wspólne i niezmieniane bez ticketu.
7. **Bramki fazowe:** kolejna faza startuje po spełnieniu kryterium wyjścia; nie ma sztywnych dat. Krótkie synchroniczne demo przy zamknięciu fazy.

---

## 7. Fazy rozwoju

Nakład jest orientacyjny i dopasowywany do tempa zespołu. Brak przypisań osób i brak sztywnych terminów.

| Faza | Epic | Zakres | Nakład orientacyjny | Kryterium wyjścia |
| --- | --- | --- | --- | --- |
| 1 | `PZ-F1` Fundamenty i kontrakt | scaffold monorepo, GitHub/Jira setup, `openapi.yaml` v1, Compose + Postgres + API skeleton, CI, frontend shell, ADR | ~1 tydzień | `docker compose up` daje `/health`, spec się waliduje, CI zielone, tablica gotowa |
| 2 | `PZ-F2` Backend core | modele + Alembic, auth JWT/RBAC, device tokens, pojazdy/urządzenia, ingest JSON, import plików, odczyt tras, katalog DTC, seed, testy | ~2–3 tygodnie | oba fixture'y importują się, RBAC działa, OpenAPI zgodne z implementacją |
| 3 | `PZ-F3` Frontend MVP | klient z OpenAPI, login + guardy, widoki 3 ról, wykresy, importer, UX, testy | ~2–3 tygodnie | demo 3 ról na realnym API |
| 4 | `PZ-F4` AI i analityka | Health Score v1, katalog DTC, Isolation Forest, job po ingeście, API + overlay, retrain, testy | ~1–2 tygodnie | fault trip daje niższy score i anomalie, healthy wysoki score |
| 5 | `PZ-F5` ESP32 (placeholder) | jeden epic + szkic protokołu; stories dopiero gdy sprzęt wstanie | wg dostępności sprzętu | szkic protokołu + plik zgodny z `/api/v1/trips` |
| 6 | `PZ-F6` Hardening i hosting | prod Dockerfile, proxy/HTTPS/CORS, limit rozmiaru wysyłanej trasy w proxy, backupy, CI/CD, observability, security, load test | ~1–2 tygodnie | publiczny URL HTTPS, auth działa |
| 7 | `PZ-F7` Rozszerzenia | kasowanie DTC, VIN auto, PDF, e-mail, VCDS CSV, tuning modelu | po Fazie 6 | tylko po Fazie 6 |

Zależności faz: `F1 → F2 → F3`, `F2 → F4`, `F6` po `F3` i `F4`, `F5` równolegle gdy sprzęt dostępny, `F7` na końcu. Frontend (F3) może zacząć shell UI wcześniej, ale widoki danych startują po endpointach ingestu i odczytu z F2.

---

## 8. Definition of Done

Zadanie jest ukończone, gdy:

1. Kod zaimplementowany i spełnia kryteria akceptacji ticketu.
2. `ruff`/`eslint`/`tsc`/`build` przechodzą lokalnie i w CI.
3. Testy jednostkowe lub integracyjne dodane dla nowej logiki; uruchomione lokalnie.
4. `docs/api/openapi.yaml` zaktualizowane, jeśli zmieniono API.
5. PR zreviewowany i zmergowany przez squash do `main`.
6. Ticket powiązany z PR i zamknięty; labelki `area-*` i `phase-*` ustawione.
7. Zmiana działa w `docker compose up` na czystej bazie (dla backendu/infra).
8. Dokumentacja lub ADR zaktualizowane, jeśli zmiana dotyczy decyzji architektonicznej.
9. Dla UI: działa dla właściwej roli, jest responsywne i ma stany ładowania/błędu.

---

## 9. Środowisko lokalne

### 10.1. Wymagania

- Docker + Docker Compose
- Python 3.12 (opcjonalnie, do pracy poza kontenerem)
- Node.js 20+ (frontend)

### 10.2. Uruchomienie

```bash
cp .env.example .env
docker compose up --build
```

- API: `http://localhost:8000`, dokumentacja: `http://localhost:8000/docs`
- Health: `http://localhost:8000/health`
- PostgreSQL: `localhost:5432` (dane w nazwanym wolumenie)
- Frontend lokalnie: `cd frontend && npm install && npm run dev` (proxy do API)

### 10.3. Zasady

- Każdy członek zespołu uruchamia backend lokalnie z tego samego `compose.yaml`.
- `.env` nie trafia do repozytorium; zmiany zmiennych opisujemy w `.env.example`.
- Reset bazy: `docker compose down -v`.
- Migracje: `docker compose exec api alembic upgrade head`.
- Seed demo (użytkownicy, pojazd, urządzenie, fixture'y tras): `docker compose exec api python -m app.db.seed` po migracjach, szczegóły w [backend/README.md](../backend/README.md).

---

## 10. Testy i jakość

| Warstwa | Narzędzia | Zakres |
| --- | --- | --- |
| Backend | pytest, httpx TestClient | auth, RBAC, ingest, import, odczyt, DTC, health |
| Frontend | vitest, Testing Library, Playwright (smoke) | logika, komponenty, ścieżki krytyczne |
| AI | pytest | score, anomalie, regresja fixture'ów |
| Kontrakt | walidacja OpenAPI | zgodność spec i implementacji |
| Infra | smoke po `compose up` | health, migracje, seed |

Zasady:

- Fixture'y `data/trips` są podstawą testów integracyjnych; nie zmieniamy ich bez ticketu.
- Każdy bug naprawiony przez PR zawiera test regresyjny.
- Bramka PR: lint + build + testy (sekcja 4.6).
- Testy uruchamiane lokalnie przed PR są obowiązkowe. Testy na PostgreSQL można zostawić CI.

---

## 11. Ryzyka i mitygacje

| Ryzyko | Wpływ | Mitygacja |
| --- | --- | --- |
| Frontend czeka na backend | Bezczynność w Fazie 2 | Shell UI w Fazie 1, auth UI po backendowym auth, widoki danych po endpointach ingestu i odczytu z Fazy 2 |
| Opóźnienie sprzętu ESP32 | Brak realnych danych | Fixture'y `data/trips` wystarczają do demo; F5 jako placeholder |
| Mało danych do treningu AI | Słabe anomalie | Heurystyczny Health Score v1, Isolation Forest na healthy + danych publicznych |
| Rozjazd kontraktu i implementacji | Błędy integracji | OpenAPI jako źródło prawdy, review z obu obszarów, testy konformancji |
| Przypadkowa duplikacja pracy | Konflikty i strata czasu | Tablica Jira, labelki obszarów, zasada jeden ticket = jedna gałąź |
| Zbyt szeroki zakres MVP | Brak czasu na demo | Rozszerzenia zamrożone do F7, bramki fazowe |
| Problemy z Postgresem lokalnie | Blokada startu | Healthcheck, named volume, `depends_on`, instrukcja resetu |
| Sekrety w repo | Incydent bezpieczeństwa | Tylko `.env.example`, review PR, rotacja tokenów |
| Testy na SQLite nie widzą błędów PostgreSQL | Regresje | `test_postgres.py` uruchamiany w CI na PostgreSQL 18 |

---

## 12. Kolejność pracy i bramki

Kolejność jest sekwencją zależności, nie harmonogramem kalendarzowym. Nakłady orientacyjne, tempo dopasowujemy na bieżąco.

```text
F1 Fundamenty i kontrakt
   └── F2 Backend core
          ├── F3 Frontend MVP
          │      └── F6 Hardening i hosting
          ├── F4 AI i analityka
          │      └── F6 Hardening i hosting
          └── F5 ESP32 (gdy sprzęt dostępny)
F7 Rozszerzenia — dopiero po F6
```

Bramki:

1. **F1:** `docker compose up` + `/health`, kontrakt v1, CI, tablica.
2. **F2:** oba fixture'y przez API, RBAC, tokeny urządzeń, testy, zgodność z OpenAPI.
3. **F3:** demo trzech ról na realnym API.
4. **F4:** fault vs healthy — score i anomalie zgodne z oczekiwaniem.
5. **F5:** pierwszy plik z urządzenia przechodzi walidację backendu.
6. **F6:** publiczny URL HTTPS z działającym auth i ingestem.
7. **F7:** tylko po zamknięciu F6, w miarę wolnych mocy.

Zasada elastyczności: jeśli faza się przeciąga, dzielimy stories na mniejsze subtaski i dowozimy demonstrowalny wycinek zamiast przesuwać daty. Zakres można przenosić między F3, F4 i F7, ale kolejność zależności technicznych (`F1 → F2 → F3/F4`) pozostaje.
