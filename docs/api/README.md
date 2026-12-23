# API contract

`openapi.yaml` (OpenAPI 3.1) to wspólne źródło prawdy dla backendu i frontendu. Zasady zmian: [contract-versioning.md](../adr/contract-versioning.md), plan: [PLAN.md](../PLAN.md).

## Podgląd w Swaggerze

Przy uruchomionym API cały kontrakt jest na <http://localhost:8000/contract>. Przycisk „Try it out” wysyła prawdziwe zapytania do lokalnego API. Operacje, których backend jeszcze nie ma, zwrócą 404 albo 405.

Strona <http://localhost:8000/docs> powstaje z kodu, więc pokazuje tylko to, co już działa. W razie różnic obowiązuje `openapi.yaml`.

## Walidacja

Z katalogu głównego repozytorium (wymaga Node.js 18+):

```bash
npx --yes @redocly/cli@1.34.5 lint docs/api/openapi.yaml
```

Spec jest poprawny, gdy komenda kończy się komunikatem `Your API description is valid`. Ostrzeżenia nie przerywają walidacji (kod wyjścia 0), błędy tak.

### Znane ostrzeżenia (świadomie zostawione)

- `info-license`: brak pola `license`. Dodamy, gdy zespół wybierze licencję.
- `operation-4xx-response` przy `POST /auth/logout`: wylogowanie jest publiczne i idempotentne, nie ma realnego błędu 4xx.
- `no-unused-components` dla `InternalServerError`: wspólna odpowiedź 500 jest zdefiniowana, ale żadna operacja jej jeszcze nie referuje.

## Przejście na 1.2.0 przed integracją

Po zmianie roli backend zwraca 401. Klient powinien odświeżyć token i sprawdzić
tożsamość użytkownika przed ponowieniem operacji. Przed tworzeniem
kont sprawdź adresy e-mail w formularzu (ASCII). Przed wysyłką z ESP32 sprawdź,
czy próbki są liczbami całkowitymi i czy ostatnie t odpowiada długości trasy
z tolerancją 5 sekund. Popraw dane po 422. Po 409 porównaj VIN i pomiary
z zapisaną trasą. Nie ponawiaj automatycznie zmienionych danych.
