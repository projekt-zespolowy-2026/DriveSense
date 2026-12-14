# DriveSense Frontend

Frontend application for DriveSense. The app lives in the top-level `frontend/`
directory of the monorepo and is built with Vite, React, TypeScript, and
Tailwind CSS.

## Requirements

- Node.js 22.18+ (required by Orval 8; CI uses Node.js 22)
- npm

## Install

Run all commands from the repository root unless noted otherwise:

```bash
cd frontend
npm ci
```

Use `npm install` instead of `npm ci` when intentionally updating dependencies.

## Development

```bash
cd frontend
npm run dev
```

Vite starts the development server and prints the local URL (by default
`http://localhost:5173`).

## Build

```bash
cd frontend
npm run build
```

The build runs the TypeScript check (`tsc -b`) and then `vite build`, writing
production assets to `frontend/dist/`.

## Lint and typecheck

```bash
cd frontend
npm run lint
npx tsc -b
```

## API client and hooks

TanStack Query hooks, fetch functions, and TypeScript models in
`src/api/generated/` are generated with Orval from the canonical OpenAPI
contract at `docs/api/openapi.yaml`. Regenerate them after any contract
change:

```bash
cd frontend
npm run generate:api
```

Generation uses `frontend/orval.config.ts` (`tags-split` mode, models in
`src/api/generated/model`, TanStack Query hooks with the `fetch` HTTP client,
and the custom `apiFetch` mutator in `src/api/mutator.ts`). The generated
directory is committed and ignored by ESLint, but it is still typechecked.
CI fails when the committed generated directory drifts from the contract. Do
not edit files in `src/api/generated/` manually; update the OpenAPI contract
or `orval.config.ts` instead.

`apiFetch` sends relative `/api/v1` requests with `credentials: "include"`,
attaches `Authorization: Bearer <access_token>` from the in-memory auth
session on protected requests (never on `/auth/login`, `/auth/register`,
`/auth/refresh`, or `/auth/logout`), maps non-2xx responses to `ProblemError`
with RFC 9457 fields, and handles JSON request bodies and empty or `204`
responses safely. On a protected `401` it runs a single shared cookie-based
refresh, reloads `/users/me` into session state, and retries the original
request once with the new Bearer token; refresh or retry failure expires the
session and clears cached queries. `403` responses never refresh or log out.

## Tests

```bash
cd frontend
npm test
```

Use `npm run test:watch` for watch mode. Tests use Vitest with a jsdom
environment, explicit imports from `vitest` (no globals), Testing Library,
`user-event`, jest-dom, and MSW for HTTP mocking.

Conventions:

- Put tests next to the code they cover as `*.test.ts` or `*.test.tsx`.
- Render components with `renderWithProviders` from `src/test/render.tsx`. It
  creates a fresh `QueryClient` per test with retries disabled, wraps the UI in
  the app-level `Toaster`, returns the client as `queryClient`, and cleans up
  through the shared setup. Pass `withAuth: true` to include `AuthProvider`
  (optionally with `strictMode` or a custom `authStore`); use `renderWithRouter`
  for router-aware tests with `createMemoryRouter`.
- MSW handlers and fixtures live in `src/test/mocks/handlers.ts`; the shared
  server in `src/test/mocks/server.ts` starts, resets, and closes with the test
  suite. Individual tests can override handlers with `server.use(...)`.
- Query by accessible role or label first, interact with `user-event`, and
  await async UI with `findBy*`/`waitFor`.
- The production retry policy lives in `src/lib/query-client.ts`; tests can
  verify it directly without waiting through retry delays.

## UI components

Base shadcn/ui primitives live in `src/components/ui/` (including input, label,
dialog, table, badge, alert, skeleton, and toast) and follow the existing
`base-sera` theme. The toast `<Toaster>` is mounted at the app root in
`src/main.tsx`, so feedback works on every route including login, and
`renderWithProviders` mirrors the same provider setup in tests. Trigger toasts
with `toast.add(...)` from `@/components/ui/toast`.

## Preview production build

```bash
cd frontend
npm run preview
```
