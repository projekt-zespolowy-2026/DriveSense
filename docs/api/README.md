# API contract

`openapi.yaml` (OpenAPI 3.1) to wspólne źródło prawdy dla backendu i frontendu. Zasady zmian: [contract-versioning.md](../adr/contract-versioning.md), plan: [PLAN.md](../PLAN.md).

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
