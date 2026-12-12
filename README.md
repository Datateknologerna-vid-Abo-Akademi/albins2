# Albins

Albins is Datateknologerna's digital songbook. The React and TanStack Router app is served as static assets from one Cloudflare Worker. Only `/api` requests run Hono. Next.js, Payload and the separate API/admin Workers are not part of this deployment.

## Local development

Use Node.js 24 and the pinned pnpm version from `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm migrate
pnpm dev
```

Vite serves both the app and the local Worker on port 5173. To exercise the production build and service worker, use `pnpm build` then `pnpm preview`. The dev and preview databases are local. `.dev.vars.example` documents the optional local setup for real Cloudflare authentication. There are no development bypasses in the Worker. Automated tests use synthetic songs, simulated Siteverify/JWKS replies, and an isolated local D1 database.

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
pnpm exec wrangler deploy --dry-run
```

## How the songbook works

- The first press of Skål verifies the visitor with Turnstile, and the Worker issues a short-lived HttpOnly cookie. The category list comes back first, about a kilobyte, so the app opens into the categories while the songs finish arriving in the background. The complete book is then saved in IndexedDB using Dexie. The PWA caches the static shell, not the API or admin assets.
- Reopen the app or a song link offline. Browsing, title and full-lyric search, page-number lookup and the reader all run locally without contacting the server.
- When online, a small revision check runs in the background. The revision changes in the same D1 transaction as the content, so it doubles as the cache key.
- The full payload is sealed before it leaves the Worker: gzip, then AES-GCM with a key derived from `SESSION_SIGNING_SECRET` and the revision (HKDF-SHA256). The summary response carries that key, and the client opens the payload with WebCrypto. The bytes on the wire are opaque, and the sealed body is smaller than the JSON it replaces.
- The edge cache is per colo and keyed by that revision: `/api/songbook/version` is cached for 30 seconds, the summary and full snapshot for 300 seconds under keys that contain the revision. A write rotates the revision, which makes the next request a miss that repopulates the cache; no purge is needed. Gated responses still validate the download cookie on every request on purpose, so they execute the Worker even on a hit; only the D1 query and JSON serialisation are skipped. The client keeps `private, no-store` because IndexedDB, not the HTTP cache, is its store.
- `/admin` loads a separate editor bundle. Editorial CRUD covers categories, song metadata and lyrics. The API validates Access JWTs, request origin and Zod inputs; imported and edited lyrics go through the same HTML sanitizer. Categories in use cannot be deleted until their songs are moved or removed.
- Every content write also appends to `audit_log` in the same D1 batch, so a change and its record commit together. An entry stores the Access email and subject claim, the action, the affected song or category, and the fields that changed; lyrics are recorded as a character count rather than copied. The editor's Logg tab reads the last 50 entries and pages back through them. The log is read-only in the app: there is no endpoint that edits or deletes entries. Nothing prunes it yet, so trim it on a schedule you are comfortable with, for example `DELETE FROM audit_log WHERE at < (unixepoch('now', '-365 day') * 1000);`.

Turnstile adds friction to bulk download. It cannot stop someone who has obtained an offline copy from extracting it, and that copy does not expire. Do not cache `/api/*` at the CDN. If traffic warrants it, add an edge rate limit to `POST /api/session` and `GET /api/songbook` outside the app.

## Migrate the corpus

Use a new D1 database. Do not apply these migrations to the existing Payload or prototype database. Keep the old app and database intact for rollback.

1. Take a final authenticated export from the previous songbook API, using a local or approved operator environment. Save the single songbook object (not the session response) as `.migration/songbook-reference.json`. A previous export in that format also works for rehearsals. Never commit the export.
2. Prepare import SQL, apply the migrations, and load the SQL into an empty database. Rehearse locally first:

   ```sh
   pnpm import:songs
   pnpm migrate
   pnpm exec wrangler d1 execute DB --local --file .migration/albins-import.sql
   ```

   `pnpm import:songs [source.json] [output.sql]` validates and sanitizes the export without touching D1. It preserves song/category IDs and both page numbers. It intentionally does not delete or overwrite rows, and refuses to overwrite an existing output file. Use a fresh database for another rehearsal. If import fails, inspect the database before retrying instead of assuming it is empty.
3. Compare category and song counts, representative formatted lyrics, `/song/:id` links, and both page-number searches with the old app. Existing editor accounts and sessions are not imported. Set up editors in Access instead. Browsers download the new edition once.

To seed a clone with synthetic content, pass `tests/demo-songbook.json` as the source. Schema changes use `pnpm migrate:create --name <name>`; check in the generated migration and metadata.

## Cutover from the Payload stack

The old Worker (`albins`) and its database stay deployed and unchanged until the new Worker owns the route. The data path in this section has been rehearsed: exporting production and importing it into a fresh database yields 14 categories, 260 songs, and 260 lyric bodies whose SHA-256 hashes match the source row for row.

Prerequisites: Wrangler authenticated to the right account, `CLOUDFLARE_ACCOUNT_ID` exported, Node 24.

### 1. Freeze edits and export

Ask editors to stop, then export the three content tables. Only songbooks, categories and songs are read; Payload users, password hashes and sessions never leave production.

```sh
pnpm export:legacy --json .migration/prod-songbook.json --sql .migration/prod-songbook.sql
```

The script prints the category and song counts and refuses to write anything if a song points at a missing category. Compare the counts with the database you expect to leave behind.

### 2. Create and load the new database

```sh
pnpm exec wrangler d1 create albins-single-worker
```

Put the returned `database_id` into `wrangler.jsonc`, then apply the migrations and the export to the empty database:

```sh
pnpm exec wrangler d1 migrations apply DB --remote
pnpm exec wrangler d1 execute DB --remote --file .migration/prod-songbook.sql
pnpm exec wrangler d1 execute DB --remote --command "select (select count(*) from categories) as categories, (select count(*) from songs) as songs, (select count(*) from songs where content_html is not null) as with_lyrics"
```

Expected: 14 categories, 260 songs, 260 with lyrics. The import refuses to overwrite, so if it fails halfway, inspect the database before rerunning; starting from a fresh database is the safe path.

### 3. Access applications

Zero Trust is not enabled on the account yet. Enable it on the Free plan, pick the team domain (for example `datateknologerna`), and choose a login method; One-time PIN works without an identity provider, and Google or another IdP can be added later.

Create **one** self-hosted Access application on `albins.app/admin`, with an Allow policy for the editors (named emails or an IdP group).

The editor UI and its JSON API both live under that path: the app is served at `/admin`, and the API is at `/admin/api/*`. One application means one Access session, which is the point. Two applications (`/admin` and a separate `/admin/api`) hold separate sessions, and the editor's `fetch` calls cannot complete an Access login redirect, so the UI loads and then fails on its first data request.

`ACCESS_AUD` is the audience of that application, and `ACCESS_TEAM_DOMAIN` is the exact HTTPS team domain. The application inherits the identity provider and MFA configured in Zero Trust, and removing an editor is done there.

Every admin API route fails closed without a valid assertion, so deploying before Access exists cannot expose data. It only makes the editor unusable until the app is in place. A staging hostname needs its own application and its own audience; keep one audience per deployment rather than accepting both.

### 4. Secrets and Turnstile

```sh
openssl rand -hex 32   # SESSION_SIGNING_SECRET, never reuse the old value
pnpm exec wrangler secret put SESSION_SIGNING_SECRET
pnpm exec wrangler secret put TURNSTILE_SECRET
```

`TURNSTILE_SECRET` is the existing widget's secret, the same one the old Worker holds. The new Worker checks the `session` action and the hostname, so the widget must allow the serving hostname. For a staging hostname, add it to the widget's domains and to `TURNSTILE_HOSTNAMES`; remove it from the allowlist before the final deployment so production accepts only `albins.app`.

### 5. Stage the deployment

`wrangler.jsonc` has no route, so a deploy is not public. Attach a temporary custom domain and verify:

```sh
pnpm build
pnpm exec wrangler deploy --config dist/albins_single_worker/wrangler.json --domain next.albins.app
```

Check, against the real corpus: the start screen and a Turnstile download, categories, search on title, lyric and both page numbers, a song with two page numbers, an offline reload, the editor redirect to Access, one save, and the new Logg entry. The browser tests cover the same paths with synthetic data, but only the staged deployment proves Turnstile and Access.

### 6. Old clients and their cached pages

The old service worker fetches navigations network-first and only falls back to its cache when the network fails. After the swap, a returning visitor therefore gets the new HTML from the network, and its hashed assets are fetched rather than served from the old cache. The new service worker then installs, claims the clients and deletes the outdated caches. No interim deployment is needed.

The one residual case is a visitor who is fully offline during the swap: they keep the old cached book until they are online again, which is acceptable. Their `/api/songbook` request is network-first as well, so the worst outcome is the older saved copy for one visit.

### 7. Swap the route

Production is currently served by two Workers: `albins` owns `albins.app/*`, and `albins-api` owns the more specific `albins.app/api/unlock*` and `albins.app/api/songbook*`. A more specific route wins, so the new Worker does not receive songbook traffic until those two routes are removed. Swap in this order:

1. Add the production route to `wrangler.jsonc`, rebuild and deploy. This takes over the apex; `/api/*` still goes to `albins-api` for a moment.
2. Delete both routes from `albins-api` in Workers & Pages, Domains. `/api/songbook`, `/api/session` and `/api/config` then fall through to the new Worker.

The window between the two is short and only breaks downloads that start in it. Do not remove the `albins-api` routes first: the old site would lose its API before the new Worker has the route.

The route must live in the committed configuration, otherwise the next CI deploy uploads a Worker without it and the site goes dark:

```jsonc
"routes": [{ "pattern": "albins.app/*", "zone_name": "albins.app" }]
```

```sh
pnpm build
pnpm exec wrangler deploy --config dist/albins_single_worker/wrangler.json
```

Deploying with the route replaces the old Worker for the apex. Remove the staging domain afterwards.

### 8. Verify and keep the rollback path

Verify the production checklist again, then confirm the D1 row counts and that one new audit entry appears after an editor save. Keep the old Worker and its database for at least a week.

Rollback is the route: deploy the old configuration from the Payload checkout, reattach `albins.app/*` to `albins`, and re-add the two routes to `albins-api`. The old database is untouched. Any edit made on the new stack after the swap is not in the old database, so export or reconcile it before rolling back if edits have already happened.

### 9. Workers Builds

The repository is connected to Cloudflare Workers Builds, with `main` as the production branch, so a merge deploys. Cut over manually and only hand deployment back to CI once the new Worker is verified:

1. Before merging anything, open the existing `albins` project under Workers & Pages and disable its automatic deployments (or point its production branch at a dead branch). Record its settings, because rollback may need them: build `pnpm run build:worker`, deploy `npx wrangler deploy`, root `/`.
2. Do steps 1 to 8 above by hand. The old project stays disabled, so a push to `main` cannot redeploy the old stack or race the swap.
3. Merge this branch to `main` with the production route already committed in `wrangler.jsonc`.
4. Create a new Workers Builds project for this repository targeting the `albins-single-worker` Worker, root `/`, production branch `main`, with these values in **both** the `Production` and `Previews Base` scopes:

   | Setting | Value |
   | --- | --- |
   | Build command | `pnpm install --frozen-lockfile && pnpm build` |
   | Deploy command | `pnpm exec wrangler deploy` |
   | Build variables | none |

   The deploy reuses the configuration the Vite plugin writes during `pnpm build`, so it must run after the build in the same workspace. No build-time secret is needed; the Worker reads Turnstile and Access configuration at runtime.
5. Push a no-op commit or use the manual deploy button and confirm the new build keeps the route and the Workers Logs show requests.
6. Keep the old `albins` project disabled and its Worker deployed as the rollback target. Deleting it is a separate decision after a stable week.
