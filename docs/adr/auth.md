# Model autoryzacji

## Kontekst

System będzie docelowo hostowany publicznie. Z tego samego API korzysta panel webowy oraz urządzenia ESP32, a backend i frontend rozwijają się równolegle. Autoryzacja musi powstać przed kodem, aby role, tokeny i sposób przekazywania poświadczeń nie zmieniały się przypadkowo w trakcie implementacji.

Wymagania: uwierzytelnianie użytkowników przez JWT z tokenem dostępowym i odświeżającym, hashowanie haseł Argon2id, kontrola dostępu oparta na rolach po stronie backendu oraz osobne tokeny urządzeń ESP32. Ten ADR zapisuje uzasadnienie decyzji z `PLAN.md` §2, §2.1–2.3. Szczegóły endpointów i schematów należą do `contract-versioning.md` i `docs/api/openapi.yaml`; ten dokument ich nie duplikuje.

## Decyzja

### Użytkownicy i tokeny

- Użytkowników tworzy administrator. Endpoint `POST /auth/register` jest w kontrakcie tylko na zapas (tworzy rolę `driver`) i w MVP nie jest używany. W MVP nie ma też samoobsługowego resetu hasła, weryfikacji e-mail, 2FA ani logowania społecznościowego.
- Token dostępowy to JWT podpisany HS256, ważny 15 minut. Token odświeżający to JWT ważny 7 dni.
- Sekret HS256 pochodzi z env i ma co najmniej 32 bajty; rotacja sekretu należy do F6.
- Tokeny są przekazywane jako `Authorization: Bearer <access_token>`.
- Access token zawiera `sub`, `role`, `type`, `iat`, `exp`. Refresh token zawiera `sub`, `type`, `iat`, `exp` i nie zawiera `role`.
- `type` rozróżnia `access` i `refresh`; backend odrzuca token o niewłaściwym typie.
- Przy odświeżaniu backend wczytuje użytkownika z bazy, sprawdza `users.status` i wydaje access token z aktualną rolą. Użytkownik `disabled` lub usunięty dostaje 401.
- Refresh nie przedłuża sesji: nowy access token dostaje nowe `exp`, ale refresh zachowuje pierwotne 7 dni. Brak sliding expiration.
- Logout usuwa tokeny po stronie klienta. W MVP nie ma serwerowej listy unieważnień.
- Access token jest trzymany tylko w pamięci frontendu. Refresh token jest ustawiany przez backend jako cookie `httpOnly`, `Secure`, `SameSite=Lax`; JavaScript go nie czyta.
- Brak lub niepoprawny token → 401 z `WWW-Authenticate: Bearer`. Poprawny token bez uprawnień → 403. Dokładny format błędów należy do `contract-versioning.md`.
- Tokeny nie trafiają do URL-i ani logów. HTTPS jest obowiązkowe.

### Transport i same-origin

- Frontend wywołuje API ścieżkami relatywnymi, np. `/api/v1/trips`, i nie zna publicznego adresu backendu.
- W developmencie Vite dev server proxy przekazuje `/api` do `http://localhost:8000` (lub `http://api:8000` w Docker Compose). Przeglądarka widzi tylko origin frontendu.
- W produkcji reverse proxy (Nginx/Caddy) serwuje statyczny frontend i przekazuje `/api` do backendu pod tą samą domeną. Backend nie jest wystawiony publicznie.
- W same-origin CORS nie jest potrzebny. Jeśli middleware CORS zostanie dodany, nie może łączyć `allow_origins=["*"]` z credentials.
- Refresh cookie jest host-only: bez atrybutu `Domain`, z `Path=/`, `HttpOnly`, `Secure`, `SameSite=Lax`. W dev po HTTP `Secure` jest wyłączone albo dev działa po HTTPS.
- `SameSite=Lax` chroni przed większością CSRF; przy przejściu na `SameSite=None` wymagane są tokeny CSRF albo BFF.
- Rozdzielenie na `app.example.com` i `api.example.com` jest osobnym originem i wymaga CORS z credentials, `SameSite=None; Secure` oraz ochrony CSRF. Domyślnie tego unikamy.

### Role i uprawnienia

- Role: `driver`, `mechanic`, `admin`.
- Rola jest claimem w access tokenie. Backend egzekwuje ją na każdym endpoincie; domyślnie odmawia dostępu.
- `driver`: własne pojazdy, własne trasy, Health Score, ostrzeżenia i uproszczone DTC.
- `mechanic`: wszystkie trasy i pojazdy w serwisie, pełne DTC, wykresy PID, podpowiedzi diagnostyczne i zlecenie analizy.
- `admin`: użytkownicy (w tym `users.status`), pojazdy, urządzenia, tokeny urządzeń i przypisania.
- Rola to za mało: backend sprawdza też własność zasobu. `driver` nie może odczytać trasy innego kierowcy przez zgadnięcie ID.
- Frontend tylko ukrywa niedostępne widoki; nie jest granicą bezpieczeństwa.
- Przy każdym żądaniu z JWT backend sprawdza aktualny status i rolę konta. Niezgodna rola lub nieaktywne konto daje 401. Po zmianie roli klient powinien odświeżyć token i wyczyścić dane starej roli.

### Tokeny urządzeń

- Token urządzenia to losowy, nieprzezroczysty ciąg 256 bitów (`secrets.token_urlsafe(32)`).
- W bazie przechowywany jest wyłącznie hash SHA-256 w `devices.token_hash`. Token jest pokazywany administratorowi tylko raz.
- SHA-256 wystarcza, bo token ma 256 bitów entropii; Argon2id jest zarezerwowany dla haseł.
- Nagłówek urządzenia to `X-Device-Token`. Jest akceptowany wyłącznie na ingestcie trasy (`POST /api/v1/trips`).
- Token urządzenia nie daje dostępu do endpointów użytkownika, odczytu tras ani zarządzania. Token użytkownika nie może być użyty jako token urządzenia i odwrotnie.
- Token jest źródłem tożsamości urządzenia. Payload `device_id` musi się zgadzać; przy niezgodności backend zwraca 403.
- Jeśli payload zawiera `vin`, musi on odpowiadać pojazdowi przypisanemu do urządzenia; przy niezgodności 403. Jeśli `vin` nie występuje, używany jest pojazd przypisany do urządzenia.
- Urządzenie musi mieć przypisany pojazd przed ingestem; brak przypisania → 403.
- Wyjątek: gdy trasa o tej samej parze `(device_id, start_time)` jest już zapisana, pojazdu i `vin` nie sprawdzamy ponownie. Nic nowego nie zapisujemy, a ponowiona wysyłka ma się udać także po przełożeniu urządzenia do innego auta. Odpowiedź to 200 albo 409 zgodnie z `PLAN.md` §2.1.
- `devices.status` (`active`/`revoked`) steruje dostępem. Revocation i rotacja należą do administratora. Tokeny urządzeń nie mają automatycznego terminu ważności w MVP.
- `last_seen_at` jest aktualizowane po udanym ingestcie.

### Hasła i e-mail

- Hasła są hashowane Argon2id przez `argon2-cffi`: 64 MiB pamięci, 3 iteracje, parallelism 1. Parametry są konfigurowalne i dobrane tak, by pojedynczy hash trwał około 0,3–1 s.
- Przy logowaniu backend sprawdza `check_needs_rehash()` i w razie potrzeby przelicza hash nowymi parametrami.
- Minimalna długość hasła to 12 znaków. Nie narzucamy reguł złożoności; dopuszczamy długie frazy. Ustawiamy górny limit długości, aby uniknąć DoS przez hashowanie.
- E-mail jest normalizowany do lowercase przy tworzeniu użytkownika i logowaniu.
- Hasła i tokeny nigdy nie trafiają do logów.

### Poza zakresem MVP

Włączenie publicznej rejestracji (`POST /auth/register` jest zarezerwowany w kontrakcie), samoobsługowy reset i zmiana hasła, weryfikacja e-mail, 2FA, logowanie społecznościowe, rate limiting logowania, blokada konta, audit log, natychmiastowe unieważnianie tokenów oraz automatyczne wygasanie tokenów urządzeń. Te elementy są bramką F6 przed publicznym wdrożeniem.

**Rozważone odrzucone opcje:** sesje cookie dla użytkowników (wymagają stanu serwera i CSRF, ale nie dają przewagi w API); nieprzezroczysty refresh token w bazie (umożliwia natychmiastowe unieważnienie, ale dodaje tabelę i stan; w MVP wybieramy stateless JWT zgodnie z `PLAN.md`); przechowywanie tokenów w `localStorage` (prostsze, ale podatne na XSS); bcrypt lub PBKDF2 (dojrzałe, ale słabiej odporne na ataki sprzętowe niż Argon2id); JWT jako token urządzenia (utrudnia unieważnienie i nie wnosi potrzebnych claimów); Argon2id dla tokenów urządzeń (niepotrzebny koszt przy 256-bitowej entropii); zaufanie `device_id`/`vin` z payloadu (pozwala podszyć się pod inne urządzenie lub pojazd); rate limiting i blokada konta w MVP (odłożone do F6, gdzie pojawia się publiczny hosting); osobne subdomeny dla frontendu i API (więcej CORS, cookie i CSRF; wybieramy same-origin).

## Konsekwencje

### Pozytywne

- Brak stanu sesji w MVP; access token jest bezstanowy.
- Krótki czas życia access tokenu ogranicza skutki wycieku.
- Argon2id mocno utrudnia ataki słownikowe i sprzętowe na hasła.
- Tokeny urządzeń są niezależne od tokenów użytkownika i można je unieważnić pojedynczo.
- Backend jest jedynym źródłem decyzji autoryzacyjnych; frontend nie jest granicą bezpieczeństwa.
- Refresh token nie jest czytelny dla JavaScriptu.
- Same-origin upraszcza CORS, cookie i konfigurację frontendu.

### Negatywne

- Sprawdzenie uprawnień wymaga odczytu konta z bazy. Wylogowanie usuwa cookie, a sam JWT zachowuje termin ważności.
- Cookie z refresh tokenem wymaga poprawnego CSRF i założenia same-origin; rozdzielenie originów wymaga CORS z credentials.
- Argon2id zwiększa koszt CPU i pamięci logowania.
- Tokeny urządzeń są długowieczne; wyciek wymaga ręcznej rotacji.
- Brak rate limitingu, blokady konta i audit logu w MVP.
- HS256 opiera się na wspólnym sekrecie; rotacja jest ręczna.
- Logout jest tylko po stronie klienta.
- Same-origin wymaga Vite proxy w dev i reverse proxy w F6.

### Kiedy ponownie rozważyć

- Przed publicznym wdrożeniem w F6 → rate limiting, audit log i natychmiastowe unieważnianie tokenów.
- Potrzeba natychmiastowego odebrania roli, blokady użytkownika lub unieważnienia sesji → sprawdzanie roli/statusu w bazie, `token_version` albo nieprzezroczysty refresh token.
- Więcej niż jedna domena lub subdomena frontendu → `SameSite=None; Secure` i tokeny CSRF albo BFF.
- Wzrost floty urządzeń lub incydent wycieku → terminy ważności i automatyczna rotacja tokenów urządzeń.
- Argon2id okaże się zbyt wolny lub zbyt szybki → zmiana parametrów i rehash przy logowaniu.
- Więcej niż jeden serwis → asymetryczne JWT (RS256/EdDSA) oraz `iss`/`aud`.
- Potrzeba 2FA lub SSO → zewnętrzny dostawca OIDC.
