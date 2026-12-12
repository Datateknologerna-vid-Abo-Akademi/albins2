# Repository Guidelines

## Structure
- One Cloudflare Worker serves the Vite SPA as Static Assets and runs Hono for `/api` only. Keep the public shell static. Keep editor code in its lazy route.
- `src/client/public/` contains the public routes, Dexie storage and MiniSearch. `src/client/admin/` contains editor pages and editor-only UI. `src/client/api.ts` is the Hono RPC client.
- `src/server/` holds the Worker, routes, middleware, services and Drizzle schema. `src/shared/schemas.ts` holds Zod contracts. Use type-only imports from the Worker in browser code.
- `migrations/` contains generated Drizzle migrations. `scripts/` holds local import and test tooling. `public/` contains static assets and their headers; Vite generates the service worker.

## Commands
- `pnpm install --frozen-lockfile` matches CI. `pnpm dev` runs Vite and the local Worker on port 5173. `pnpm build` creates the deployable output; `pnpm preview` serves it locally.
- `pnpm migrate` applies migrations to local D1. Generate new schema migrations with `pnpm migrate:create --name <name>` and check in the generated metadata. Use a generated custom migration for triggers and seed rows that Drizzle does not model.
- `pnpm import:songs` prepares import SQL without touching a database. Apply it only to a freshly migrated database. Use the synthetic fixture for tests and keep production exports ignored.
- `pnpm typecheck`, `pnpm test`, `pnpm build`, and `pnpm test:e2e` are the CI checks. The browser suite needs a build and Playwright Chromium.

## Conventions and boundaries
- Use TypeScript with strict types, two-space indentation, single quotes and no semicolons. Use `@/*` for client aliases. Use relative imports in scripts and Worker code that might be bundled outside Vite.
- Keep songbook navigation and search local, including titles, lyrics and both page numbers. Verify old URLs, offline deep links and the download barrier after changes. Cache only public static assets in the service worker, never API data or editor chunks.
- The full songbook is sealed with AES-GCM over gzip, keyed by HKDF from the session signing secret and the revision. The summary response delivers the key. Change one side only together with the other, and keep the sealed body opaque in tests.
- Keep Turnstile verification at snapshot download and fail closed. Keep Access JWT validation on every editor API route. Do not add a runtime dev auth bypass. Sanitize lyrics on writes/imports and test the rendered output against synthetic data.
- Every content mutation writes its `audit_log` row in the same D1 batch, and the row's actor comes from the verified Access claims only. New write routes must keep that pairing, must not log lyric bodies, and must not expose a way to edit or delete audit entries.
- `.dev.vars` stays ignored. Update `.dev.vars.example` and regenerate Worker types with `pnpm generate:cloudflare-types` when bindings change. The local database ID placeholder and local hostnames must not ship to production.

## Reviews
- Write concise, present-tense commit subjects. Include the problem, summary, checks and any schema/import steps in PR descriptions. Include screenshots for visible changes to the start screen or editor.
