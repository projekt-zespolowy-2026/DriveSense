# Wybór stosu technologicznego

## Kontekst

Projekt rozwija trzech ludzi w jednym repozytorium. System składa się z API, modułu AI, panelu webowego i przyszłego firmware'u ESP32, a backend i frontend mają pracować równolegle na wspólnym kontrakcie API. Potrzebujemy szybkiego startu, jednego środowiska Python dla API i AI, typowanego frontendu, PostgreSQL od pierwszego dnia oraz lokalnego środowiska opartego na Docker Compose.

Ograniczenia: brak dedykowanego zespołu DevOps, praca fazami, Python 3.12 w planie, Node.js 20+ w planie (Node 20 jest już po EOL, więc wybieramy nowszy LTS) i PostgreSQL 18.

Ten ADR zapisuje uzasadnienie decyzji z `PLAN.md` §2. `PLAN.md` pozostaje zatwierdzonym planem; rozbieżność wymaga świadomej aktualizacji jednego z dokumentów.

## Decyzja

| Obszar | Decyzja |
| --- | --- |
| Repozytorium | Monorepo z katalogami `backend/`, `frontend/`, `firmware/`, `docs/`, `data/`; bez Nx, Turborepo i workspace orchestratora |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2 w trybie synchronicznym, `psycopg` 3, Alembic, Pydantic v2, `uv` |
| Frontend | Node.js 22 LTS, npm, Vite, React, TypeScript, React Router 7, Tailwind CSS, shadcn/ui, TanStack Query, Recharts; aktualne stabilne wersje w momencie scaffoldingu, dokładne wersje w `package-lock.json` |
| Baza danych | PostgreSQL 18 (`postgres:18-alpine`); szczegóły w `database.md` |
| AI | Python, scikit-learn, pandas, numpy; osobny proces workera odpytujący bazę o trasy bez raportu; szczegóły w Fazie 4 |
| Firmware | ESP32, C/C++ i PlatformIO; placeholder, szczegóły w Fazie 5 |
| Środowisko lokalne | Docker Compose: `api` + `postgres`, hot reload, healthchecki |
| Zależności | `uv.lock` i `package-lock.json`; pinujemy główne wersje runtime, dokładne wersje bibliotek w lockfile'ach |

Backend korzysta z synchronicznego SQLAlchemy 2 i endpointów `def`, dzięki czemu FastAPI wykonuje je w puli wątków. Async SQLAlchemy i `asyncpg` odkładamy do czasu, gdy pojawi się realne wąskie gardło wydajności.

Routing panelu to React Router 7 w trybie biblioteki (`createBrowserRouter` + `RouterProvider`) z sekcjami tras `/driver`, `/mechanic` i `/admin` oraz przechwytaniem nieznanych adresów (`path: "*"`). Świadomie odstawiamy wymagane przez PZ-112 leniwe ładowanie tras: na etapie scaffolda wszystkie komponenty lądują w jednym pakiecie, a bezpośrednie importy upraszczają konfigurację — przejście na `lazy` później nie wymaga zmiany struktury tras. Odrzuciliśmy TanStack Router: w pełni typowane trasy nie rekompensują narzutu typegen i mniej znanego modelu przy zespole trzech osób.

Kontrakt API (OpenAPI 3.1), autoryzacja (JWT/RBAC + tokeny urządzeń) i szczegóły bazy danych są przedmiotem odpowiednio `contract-versioning.md`, `auth.md` i `database.md`; ten ADR ich nie duplikuje.

**Rozważone odrzucone opcje:** polyrepo (niezależne wdrożenia, ale dryf kontraktu i zbędny narzut dla trzech osób); Node/Express lub Django (gorsze połączenie z modułem AI w Pythonie); Next.js (SSR nie jest potrzebne dla panelu SPA); SQLite lub MySQL (gorsza zgodność z produkcją i słabsze wsparcie dla JSONB oraz ograniczeń); Nx/Turborepo/pnpm workspaces (przedwczesna optymalizacja bez współdzielonych pakietów JS); async SQLAlchemy + `asyncpg` (większa złożoność niż wymaga MVP); FastAPI `BackgroundTasks` lub Celery + Redis dla AI (`BackgroundTasks` nie jest trwałe, a Redis dodaje infrastrukturę; worker odpytujący bazę wystarcza).

## Konsekwencje

### Pozytywne

- Jeden klon, jeden `compose.yaml` i jeden wspólny kontrakt API.
- API i moduł AI korzystają z tego samego środowiska Python.
- Typowany frontend i PostgreSQL od pierwszego dnia.
- Prosty onboarding i powtarzalne środowisko lokalne.
- Lockfile'y dają reprodukcyjne buildy w Dockerze i CI.

### Negatywne

- Trzy technologie w jednym repozytorium: Python, Node.js i C++.
- Większe repozytorium i bardziej złożona macierz CI.
- Trzeba utrzymywać `uv.lock`, `package-lock.json` i wersje runtime.
- Brak niezależnych wdrożeń w MVP.
- Synchroniczny SQLAlchemy może wymagać zmiany przy dużym obciążeniu.
- Osobny worker AI to dodatkowy proces do uruchomienia i monitorowania.

### Kiedy ponownie rozważyć

- Zespół urośnie lub pojawią się współdzielone pakiety JS → orchestrator monorepo.
- Opóźnienie lub trwałość analizy AI stanie się problemem → kolejka/Redis albo osobny serwis.
- I/O bazy stanie się wąskim gardłem → async SQLAlchemy/`asyncpg`.
- Pojawi się potrzeba niezależnych wdrożeń → podział repozytorium lub serwisów.
- Node.js 22 lub Python 3.12 zbliży się do EOL → ADR aktualizacji runtime.
- Pojawi się potrzeba SSR/SEO → Next.js.
