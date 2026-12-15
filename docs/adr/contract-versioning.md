# Wersjonowanie kontraktu API

## Kontekst

Backend, frontend i urządzenia ESP32 rozwijają się równolegle i muszą uzgadniać jeden kontrakt. `docs/api/openapi.yaml` w OpenAPI 3.1 jest źródłem prawdy, a zmiany API zaczynają się od specyfikacji, nie od kodu. Ten ADR określa zasady wersjonowania, zmian łamiących, deprecacji, formatu błędów oraz review i walidacji kontraktu. Nie duplikuje endpointów ani schematów — te należą do `openapi.yaml`, `auth.md` i `database.md`.

Punkt odniesienia: `PLAN.md` §2, §2.1, §4.3, §4.6 i §6.1.

## Decyzja

### Źródło prawdy i workflow

- `docs/api/openapi.yaml` jest jedynym źródłem prawdy dla API.
- Pracujemy contract-first: zmiana specyfikacji → review backendu i frontendu → implementacja backendu → klient frontendu.
- Schemat generowany przez FastAPI nie jest źródłem prawdy. Zgodność implementacji ze specyfikacją jest sprawdzana przez review; automatyczne testy konformancji są poza MVP.
- Endpointy i schematy należą do `openapi.yaml`; ten ADR definiuje wyłącznie zasady zmian kontraktu.

### Wersjonowanie

- Wersja główna jest w ścieżce: `/api/v1`. Nowa wersja `/api/v2` powstaje tylko przy zmianie łamiącej, która musi zachować działanie starych klientów.
- `info.version` jest wersją SemVer specyfikacji: patch dla poprawek dokumentacji, minor dla zmian addytywnych, major tylko przy wprowadzeniu nowej wersji w ścieżce.
- Nie wersjonujemy API w nagłówkach, media type ani payloadzie.
- v1 zamrażamy, gdy frontend lub ESP32 po raz pierwszy zacznie korzystać z v1. Przed zamrożeniem można swobodnie zmieniać v1.
- Po zamrożeniu: zmiany niełamjące zostają w `/api/v1`; zmiany łamiące wymagają `/api/v2`, chyba że wszystkie klienty (frontend i ESP32) są aktualizowane w tym samym wdrożeniu i istnieje jawny plan migracji. Jeśli stare klienty muszą działać, wymagane jest `/api/v2` i deprecacja v1.
- Podczas przejścia v1 → v2 obie wersje są w tym samym `openapi.yaml`. Komponenty wspólne są współdzielone; rozjeżdżające się dostają sufiks `V2` lub trafiają do wersjonowanych plików komponentów. Nie kopiujemy całego drzewa schematów.

### Klasyfikacja zmian

Zmiana łamiąca (wymaga v2, chyba że zachodzi wyjątek koordynowany):

- usunięcie lub zmiana nazwy endpointu, pola lub parametru,
- zmiana typu lub formatu serializacji,
- wymuszenie opcjonalnego pola requestu,
- dodanie wymaganego pola requestu,
- usunięcie pola response, na którym polegają klienty,
- zaostrzenie walidacji,
- zmiana kodów statusu lub semantyki `type` błędu,
- zmiana nagłówków lub schematu autoryzacji,
- zmiana semantyki paginacji,
- usunięcie wartości enuma,
- zmiana domyślnej wartości, która zmienia zachowanie.

Zmiana niełamjąca (zostaje w v1):

- dodanie endpointu,
- dodanie opcjonalnego pola requestu lub response,
- dodanie opcjonalnego parametru query,
- poluzowanie walidacji,
- dodanie wartości enuma, jeśli klienty traktują enuma jako otwarty,
- dodanie nowego typu błędu, jeśli klienty obsługują ogólny `problem+json`,
- zmiany wyłącznie wydajnościowe.

Dodanie wymaganego pola response jest niełamjące tylko wtedy, gdy klienty ignorują nieznane pola; inaczej traktujemy je jako łamiące.

### Deprecacja

- Element oznaczamy `deprecated: true` w OpenAPI.
- Endpointy zwracają nagłówki `Deprecation` i `Sunset`; `Sunset` zawiera datę w formacie HTTP-date.
- Opis PR zawiera notatkę migracyjną.
- Minimalne okno deprecacji to jedna pełna faza, nie krócej niż 14 dni.
- Usunięcie następuje dopiero po potwierdzeniu migracji frontendu i ESP32.
- Poprawki bezpieczeństwa mogą być natychmiastowe, ale nadal muszą być udokumentowane.

### Błędy

- Błędy używają RFC 9457, które zastępuje RFC 7807 i zachowuje ten sam format `application/problem+json`.
- Podstawowe pola: `type`, `title`, `status`, `detail`, `instance`.
- Walidacja dodaje `errors[]` z `{field, code, message}`; opcjonalnie `trace_id`.
- `type` to stabilny URI, np. `urn:drivesense:problem:validation`; klienty rozgałęziają się po `type` i `status`, nie po `detail`.
- `instance` wskazuje ścieżkę requestu.
- Kody: `400` dla błędnego składniowo requestu, `422` dla walidacji semantycznej, `401`/`403` zgodnie z `auth.md`, `404` dla braku zasobu, `409` dla konfliktu. Duplikat ingestu zwraca `200` z informacją o duplikacie, a ta sama para `(device_id, start_time)` z inną treścią `409`, zgodnie z `PLAN.md` §2.1.

### Review i CI

- Każda zmiana `docs/api/openapi.yaml` wymaga review backendu i frontendu przez CODEOWNERS.
- PR podaje: typ zmiany (łamjąca/niełamjąca), dotknięte klienty, plan migracji lub deprecacji oraz zmianę `info.version`.
- CI uruchamia `redocly lint` (lub Spectral) oraz `oasdiff` porównujący specyfikację PR z `main`.
- `oasdiff` przerywa build przy zmianie łamiącej, chyba że PR wprowadza `/api/v2` albo ma label `breaking-change` i jawny plan migracji.
- CI uruchamia job `frontend-contract`: `npm ci`, `npm run generate:api`, sprawdza `git diff --exit-code -- frontend/src/api/generated` oraz brak nieśledzonych plików w `frontend/src/api/generated`. Różnica między wygenerowanym a zacommitowanym kodem klienta i hooków przerywa build.
- Na starcie check kontraktu (`redocly`/`oasdiff`) jest nieblokujący zgodnie z `PLAN.md` §4.6; staje się blokujący przy zamrożeniu v1. Job `frontend-contract` jest blokujący od razu, bo chroni zacommitowany katalog generowany przed dryfem.
- Automatyczne testy konformancji backendu ze specyfikacją są poza MVP; frontend testuje własny klient na handlerach MSW, niezależnie od implementacji backendu.

### Klienty

- Frontend korzysta z generowanych hooków TanStack Query, funkcji i typów z OpenAPI; nie utrzymuje ręcznie duplikatów typów.
- Klient, hooki i modele generuje Orval 8 (devDependency) z `docs/api/openapi.yaml` do commitowanego katalogu `frontend/src/api/generated/` (tryb `tags-split`, modele w `frontend/src/api/generated/model`) za pomocą `npm run generate:api`. Katalog jest ignorowany przez ESLint, ale nadal sprawdzany przez TypeScript.
- Wygenerowane funkcje i hooki korzystają z mutatora `apiFetch` (`frontend/src/api/mutator.ts`) z relatywnym `baseUrl: "/api/v1"` i `credentials: "include"`. Każda odpowiedź non-2xx jest zamieniana na typowany `ProblemError` z polami RFC 9457 (w tym `errors[]`), a dla niepoprawnego lub nie-JSON body powstaje syntetyczny problem `about:blank` z zachowanym statusem HTTP. Hooki mają błąd typowany jako `ProblemError`, a przy błędach sieciowych rozróżnienie zapewnia `isProblemError`. Mutator dołącza nagłówek `Authorization: Bearer <access_token>` z modułu sesji w pamięci dla żądań chronionych i pomija endpointy `/auth/login`, `/auth/register`, `/auth/refresh` oraz `/auth/logout`. Po odpowiedzi 401 na żądaniu chronionym uruchamia pojedynczy współdzielony refresh oparty na ciasteczku, odświeża `/users/me` w stanie sesji i ponawia pierwotne żądanie dokładnie raz z nowym tokenem; błąd refreshu lub ponowienia wygasza sesję i czyści cache zapytań, a 403 nigdy nie odświeża ani nie wylogowuje.
- Drift między kontraktem a wygenerowanym katalogiem wyłapuje job CI `frontend-contract` opisany w sekcji Review i CI.
- Frontend i ESP32 ignorują nieznane pola i nieznane wartości enumów, nie polegają na kolejności pól i obsługują `application/problem+json` po `type`.
- Dzięki temu dodawanie pól i wartości enumów jest rzeczywiście niełamjące.

### Historia zmian

- Zmiany łamiące, deprecacje, usunięcia i notatki migracyjne zapisujemy w opisie PR, a numer wersji w `info.version`.
- Nie prowadzimy osobnego changeloga: wszyscy klienci API są w tym samym repozytorium.

**Rozważone odrzucone opcje:** wersjonowanie w nagłówkach, media type lub payloadzie (mniej widoczne i trudniejsze dla ESP32); wersjonowanie po dacie (trudniejsze do przewidzenia); GraphQL (nadmiarowy dla tego API); osobne pliki `openapi.v1.yaml`/`openapi.v2.yaml` (wiele źródeł prawdy); kopiowanie całego drzewa schematów przy v2 (gwarantowany dryf); pozostanie przy RFC 7807 (9457 jest aktualne i kompatybilne); brak wersjonowania (każda zmiana łamiąca natychmiast psuje klientów); ręcznie utrzymywane typy i klient fetch zamiast Orval z generowanymi hookami TanStack Query (ryzyko dryfu i błędów typów); pozostawienie generowanego klienta i hooków bez kontroli w CI (dryf wykrywany dopiero podczas builda); automatyczne testy konformancji backendu w MVP (odłożone do F2/F3, wybieramy generowane typy i review).

## Konsekwencje

### Pozytywne

- Jawna granica kompatybilności i przewidywalny proces zmian.
- Kontrakt-first ogranicza równoległy dryf backendu i frontendu.
- Klasyfikacja zmian i `oasdiff` zamieniają politykę w automatyczną bramkę.
- Stabilny format błędów ułatwia obsługę frontendowi i ESP32.
- Generowane hooki, funkcje i typy frontendu zmniejszają ręczne duplikowanie kontraktu.
- Job `frontend-contract` wykrywa dryf wygenerowanego katalogu już w PR.
- Deprecacja i notatki migracyjne w PR dają klientom czas na migrację.

### Negatywne

- Utrzymywanie v1 i v2 równocześnie zwiększa rozmiar `openapi.yaml` i koszt review.
- Zmiana kontraktu wymaga regeneracji i commita `frontend/src/api/generated/`.
- Brak testów konformancji backendu oznacza ryzyko driftu implementacji względem specyfikacji.
- `redocly`/`oasdiff` to dodatkowe narzędzia i konfiguracja CI.
- Deprecacja wymaga dyscypliny i czasu, zanim element można usunąć.
- Koordynowana zmiana łamiąca w v1 wymaga równoczesnej aktualizacji frontendu i ESP32.
- `info.version` i notatki migracyjne w PR trzeba utrzymywać ręcznie.

### Kiedy ponownie rozważyć

- Pojawi się drift backendu względem specyfikacji → dodać testy konformancji (`schemathesis`/`openapi-core`) i mocki frontendu.
- `openapi.yaml` stanie się zbyt duży → rozdzielić komponenty lub specyfikacje per wersja.
- Flota ESP32 nie będzie mogła być aktualizowana → zaostrzyć wymóg v2 i wydłużyć deprecację.
- Pojawi się wielu zewnętrznych klientów → dłuższe okna deprecacji i formalne SLA.
- Narzędzia CI nie będą wspierać OpenAPI 3.1 → zmienić lint/diff.
- Pojawi się potrzeba niezależnego wersjonowania modułów → rozważyć osobne specyfikacje lub BFF.
