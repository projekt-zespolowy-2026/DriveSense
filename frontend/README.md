# DriveSense Frontend

Frontend application for DriveSense. The app lives in the top-level `frontend/`
directory of the monorepo and is built with Vite, React, TypeScript, and
Tailwind CSS.

## Requirements

- Node.js 20+ (CI uses Node.js 22)
- npm

## Install

Run all commands from the repository root unless noted otherwise:

```bash
cd frontend
npm ci
```

Use `npm install` instead of `npm ci` when intentionally updating dependencies.

`frontend/.npmrc` sets `legacy-peer-deps=true` because `openapi-typescript` 7
declares a peer dependency on TypeScript `^5.x` while this project uses
TypeScript 6. Remove this workaround once the tool supports TypeScript 6.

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

## API types

The TypeScript API types in `src/api/schema.d.ts` are generated from the
canonical OpenAPI contract at `docs/api/openapi.yaml`. Regenerate them after
any contract change:

```bash
cd frontend
npm run generate:api
```

The generated file is committed and ignored by ESLint, but it is still
typechecked. CI fails when the committed schema drifts from the contract.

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
  through the shared setup.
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
