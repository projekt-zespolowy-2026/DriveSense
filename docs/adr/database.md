# Baza danych

## Kontekst

System przechowuje użytkowników, pojazdy, urządzenia, trasy, próbki telemetrii, katalog DTC i raporty Health Score. PostgreSQL 18 jest wybrany od początku, aby uniknąć późniejszej migracji z SQLite i zapewnić środowisko zbliżone do hostingu. Lokalnie baza działa w Docker Compose, a zmiany schematu przechodzą wyłącznie przez Alembic.

Ten ADR określa wybór bazy, lokalne środowisko, zasady migracji, przechowywanie czasu, użycie JSONB oraz kluczowe ograniczenia. Lista encji i pól należy do `PLAN.md` §2.3; dokładne DDL należy do modeli SQLAlchemy i migracji Alembic. Ten dokument nie duplikuje pełnego schematu.

Punkt odniesienia: `PLAN.md` §2, §2.1, §2.3, §9 i §10.

## Decyzja

### PostgreSQL 18 i środowisko lokalne

- Baza to PostgreSQL 18, obraz `postgres:18-alpine`.
- Docker Compose uruchamia usługę `postgres` z nazwanym wolumenem `postgres_data`, portem `5432`, danymi z `.env` i healthcheckiem `pg_isready`.
- Usługa `api` zależy od zdrowej bazy (`depends_on: condition: service_healthy`).
- pgAdmin jest opcjonalnym profilem Compose, nie częścią domyślnego środowiska.
- Backupy, replikacja i hosting produkcyjny należą do F6.

### Alembic

- Alembic jest jedyną drogą zmian schematu. `create_all` wolno używać wyłącznie w testach.
- Autogenerate jest dozwolony, ale każda migracja jest ręcznie review'owana i poprawiana.
- W repozytorium jest dokładnie jeden head Alembica; migracje są commitowane.
- Migracje uruchamiamy jawnie (`alembic upgrade head`), nie automatycznie przy starcie API. Pozwala to uniknąć wyścigu między replikami.
- `downgrade()` jest wymagane tam, gdzie jest wykonalne; migracje nieodwracalne są opisane w pliku migracji.
- Na pustej bazie uruchamiamy `alembic upgrade head`; `alembic check` wykrywa rozjazd modeli i migracji.

### Czas

- Wszystkie znaczniki czasu używają `TIMESTAMPTZ`.
- Baza i serwer pracują w UTC; `created_at` ma domyślnie `now()`.
- API serializuje czasy jako ISO 8601 z `Z`; frontend konwertuje je do czasu lokalnego.
- `TIMESTAMP WITHOUT TIME ZONE` jest zabronione.
- `devices.last_seen_at` jest jedynym nullable timestampem w modelu.

### JSONB

- JSONB jest zarezerwowane dla danych analitycznych: `health_reports.penalties` i `health_reports.anomalies`.
- Oba pola są `JSONB NOT NULL DEFAULT '[]'`; `model_version` jest `TEXT NOT NULL`.
- Zawartość JSONB jest walidowana przez Pydantic przed zapisem.
- Dane relacyjne pozostają w typowanych kolumnach; JSONB nie zastępuje modelu relacyjnego.
- GIN dodajemy dopiero, gdy pojawi się realne zapytanie filtrujące po JSONB.

### Klucze i typy

- Klucze główne to `BIGINT GENERATED ALWAYS AS IDENTITY`.
- Klucze naturalne `users.email`, `vehicles.vin`, `devices.device_id` i `devices.token_hash` są unikalne.
- `trips.device_id` jest tekstowym FK do `devices.device_id`, zgodnie z modelem `PLAN.md` §2.3.
- `users.email` jest `TEXT NOT NULL`, zapisywany małymi literami i ma `CHECK (email = lower(email))`.
- `users.password_hash` jest `TEXT NOT NULL`.
- `devices.token_hash` jest 32-bajtowym `BYTEA` z SHA-256; plaintext nigdy nie trafia do bazy.
- `trips.vin`, `trips.vehicle_id`, `devices.vehicle_id` i `vehicles.owner_id` są nullable.
- `telemetry_samples.t` to `INTEGER NOT NULL`; wartości pomiarowe używają `NUMERIC`, nie `FLOAT`.
- `health_reports.score` to `SMALLINT CHECK (score BETWEEN 0 AND 100)`.

### Ograniczenia i usuwanie

Unikalne:

- `users.email`
- `vehicles.vin`
- `devices.device_id`
- `devices.token_hash`
- `trips(device_id, start_time)`
- `telemetry_samples(trip_id, t)`
- `trip_dtc(trip_id, dtc_code)`
- `health_reports(trip_id)`

Dodatkowe ograniczenia:

- `trips.end_time >= trips.start_time`
- wartości enumów przez `CHECK` (sekcja niżej)

Usuwanie:

- `RESTRICT`: `users` → `vehicles`, `vehicles` → `devices`, `vehicles` → `trips`, `devices` → `trips`, `dtc_catalog` → `trip_dtc`.
- `CASCADE`: `trips` → `telemetry_samples`, `trips` → `trip_dtc`, `trips` → `health_reports`.
- Użytkowników, pojazdy i urządzenia dezaktywujemy (`status`), nie usuwamy.

Indeksy nieunikalne:

- `trips(vehicle_id, start_time DESC)`
- `trip_dtc(dtc_code)`
- `devices(vehicle_id)`

### Wartości enumów

- `users.role`: `driver`, `mechanic`, `admin`
- `users.status`: `active`, `disabled`
- `vehicles.status`: `active`, `inactive`
- `devices.status`: `active`, `revoked`
- `trips.source`: `device`, `import_json`, `import_csv`
- `dtc_catalog.severity`: `critical`, `moderate`, `info`

Enumy są reprezentowane jako `TEXT` + nazwany `CHECK`, nie jako natywny typ `ENUM`. Dzięki temu dodanie wartości jest zwykłą migracją, a rollback nie wymaga przebudowy typu.

### Kanoniczne fixture'y

- `data/trips/trip_healthy.json` i `data/trips/trip_fault_p0115.json` są kanoniczne i read-only dla kodu aplikacji.
- Fixture'y nie mogą współdzielić `(device_id, start_time)`, bo łamie to unikalność i idempotencję ingestu.
- `trip_fault_p0115.json` ma teraz `start_time` i `end_time` przesunięte na `2026-11-02`, z zachowaniem 5-minutowego czasu trwania.
- Zmiana fixture'u bez ticketu jest wyjątkiem; przyszłe zmiany wymagają ticketu i aktualizacji testów.

### Konwencje nazewnictwa

- SQLAlchemy używa globalnej `naming_convention` dla kluczy głównych, obcych i unikalnych, ograniczeń `CHECK` i indeksów.
- Tabele i kolumny są w `snake_case`; tabele w liczbie mnogiej.
- Wzorce: `primary_key_<table>`, `foreign_key_<table>_<column>_<referred_table>`, `unique_<table>_<column>`, `check_<table>_<constraint>`, `index_<table>_<column>`.

**Rozważone odrzucone opcje:** SQLite lub MySQL (gorsza zgodność z JSONB, `timestamptz` i ograniczeniami); MongoDB (relacyjne zapytania i więzy są tu potrzebne); TimescaleDB (nadmiarowe dla MVP); `create_all` zamiast Alembica (brak historii migracji); automatyczne migracje przy starcie API (wyścig replik); natywny `ENUM` (trudne zmiany wartości); UUID jako PK (większe indeksy bez korzyści); `TIMESTAMP` bez strefy (niejednoznaczne czasy); `FLOAT` dla pomiarów (dryf precyzji); `citext` (wystarczy lowercase + `CHECK`); GIN na JSONB od razu (brak zapytań); dodanie `source` do klucza unikalnego (osłabia idempotencję); pozostawienie kolizji fixture'ów i izolacja testów (wybrano przesunięcie jednego fixture'u).

## Konsekwencje

### Pozytywne

- Środowisko lokalne jest zbliżone do produkcji.
- Więzy i unikalność egzekwują invariants w bazie, nie tylko w aplikacji.
- UTC i `TIMESTAMPTZ` eliminują niejednoznaczność czasu.
- JSONB daje elastyczność analityki bez rozluźniania modelu relacyjnego.
- Alembic daje powtarzalną historię schematu i review migracji.
- Kanoniczne fixture'y mogą współistnieć dzięki różnym `start_time`.

### Negatywne

- Docker jest wymagany do lokalnego rozwoju i testów.
- Migracje wymagają dyscypliny i review; `alembic check` nie zastąpi myślenia.
- JSONB może się rozjechać ze schematem, jeśli Pydantic nie jest rygorystyczny.
- Brak indeksu GIN oznacza wolniejsze zapytania po JSONB, gdy się pojawią.
- Testy na prawdziwym PostgreSQL są wolniejsze niż na SQLite.
- Zmiana fixture'u wymaga świadomej decyzji i aktualizacji testów.
- ADR nie zawiera pełnego DDL; modele i migracje są źródłem szczegółów.

### Kiedy ponownie rozważyć

- Pojawią się zapytania filtrujące po JSONB → dodać GIN.
- Wolumen telemetrii urośnie → partycjonowanie lub TimescaleDB.
- Potrzebna będzie historia raportów Health Score → zmienić klucz `health_reports` lub dodać tabelę historii.
- Pojawi się potrzeba publicznych identyfikatorów → dodać UUID obok bigint PK.
- Testy na Postgresie staną się zbyt wolne → Testcontainers z jednym kontenerem na sesję.
- Wejdą backupy, replikacja lub HA → decyzje F6.
- Zmiana fixture'ów będzie częstsza → osobny proces/ticket i testy regresyjne.
