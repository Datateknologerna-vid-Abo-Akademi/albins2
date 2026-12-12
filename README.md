# Albins

Datateknologerna's songbook, served from a single Cloudflare Worker at
[albins.app](https://albins.app). The public app is a Vite, React and TanStack
Router SPA. The same Worker runs Hono for `/api` and `/admin/api`, and stores
the content in D1 through Drizzle.

There is no separate API deployment. One Worker, one route, one database.

## What runs where

| Piece | Location |
| --- | --- |
| Static shell | Worker static assets, served without running the Worker |
| Public API | Hono, `/api/*` |
| Editor API | Hono, `/admin/api/*`, behind Cloudflare Access |
| Content | D1 `albins-single-worker`, migrations in `migrations/` |
| Offline app | IndexedDB through Dexie, search through MiniSearch |
| Bot check | Turnstile on the songbook download |
| Editor auth | Cloudflare Access on `/admin` |

`wrangler.jsonc` is the source of truth for the route, assets, bindings and
variables. The production route is committed so a CI deploy cannot publish a
Worker without it.

## The public path

1. The start screen is static. It preloads the Turnstile script and
   `/api/config`, and warms the challenge while the visitor is still looking
   at it.
2. Pressing Skål spends the ready Turnstile token. The Worker verifies it with
   Siteverify, sets a short-lived HttpOnly cookie and returns the category
   list, about a kilobyte, so the app opens into the categories immediately.
3. The full songbook follows in the background. It is the whole book in one
   response, sealed with AES-GCM over gzip, then saved in IndexedDB. The
   summary response carries the key.
4. After that, browsing, search, page numbers, the reader and deep links all
   run locally. The app only asks the server for a revision check, and only
   when it is online.

The revision is the cache key. It rotates in the same transaction as any
content write, so the edge cache invalidates without a purge. The version
endpoint is cached for 30 seconds; the summary and snapshot are cached per
revision for 300 seconds and are always re-checked against the download
cookie, so a cache hit never bypasses the gate.

## Editor

`/admin` is a lazy bundle. The single Access application on `albins.app/admin`
covers both the UI and `/admin/api`, which is why the API lives under `/admin`
and not `/api`. Two applications would hold two sessions, and a `fetch` cannot
complete an Access login redirect.

The Worker verifies the Access JWT on every editor API request: signature via
the team JWKS, issuer, audience, and request origin. Every content write and
its `audit_log` row commit in the same D1 batch. The actor comes from the
verified Access claims, and lyric bodies are logged as a character count, not
as content.

The Logg tab reads the audit log newest first. Nothing prunes it. When you want
a retention window, run something like:

```sql
DELETE FROM audit_log WHERE at < (unixepoch('now', '-365 day') * 1000);
```

## Repository layout

```
src/client/public/   public routes, reader, offline store and search
src/client/admin/    editor routes and editor-only UI
src/client/api.ts    Hono RPC client
src/server/          Worker entry, routes, middleware, services, schema
src/shared/          Zod contracts and base64 helpers
migrations/          generated D1 migrations
scripts/             import, export and local test tooling
tests/               Worker tests and Playwright suites
public/              static assets and headers
```

## Local development

Node.js 24 and the pnpm version pinned in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm migrate              # apply migrations to the local D1 database
pnpm dev                  # Vite and the local Worker on port 5173
```

`pnpm build` then `pnpm preview` exercises the production build and the
service worker. Local databases are throwaway; `.dev.vars.example` lists the
optional variables for running against real Cloudflare services. There are no
development auth bypasses in the Worker.

Checks, also run by the GitHub workflow:

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
pnpm exec wrangler deploy --dry-run
```

`pnpm test` uses Miniflare with the real migrations and synthetic songs.
`pnpm test:e2e` runs the built Worker on port 8789 with its own local D1 and
the same synthetic book.

## Configuration

Bindings and variables in `wrangler.jsonc`:

| Name | Purpose |
| --- | --- |
| `DB` | D1 database `albins-single-worker` |
| `TURNSTILE_SITE_KEY` | Public widget key |
| `TURNSTILE_HOSTNAMES` | Comma-separated hostnames accepted by Siteverify |
| `ACCESS_TEAM_DOMAIN` | `https://<team>.cloudflareaccess.com` |
| `ACCESS_AUD` | Audience of the editor Access application |

Worker secrets:

```sh
openssl rand -hex 32 | pnpm exec wrangler secret put SESSION_SIGNING_SECRET
pnpm exec wrangler secret put TURNSTILE_SECRET
```

`SESSION_SIGNING_SECRET` signs the download cookie and derives the payload key.
`TURNSTILE_SECRET` is the widget's secret from the Cloudflare dashboard.

Setting this up on a fresh account:

1. Create the D1 database, put its id in `wrangler.jsonc`, and run the remote
   migrations.
2. Create one self-hosted Access application on `albins.app/admin` with an
   Allow policy for the editors. Put its audience into `ACCESS_AUD` and the
   team domain into `ACCESS_TEAM_DOMAIN`.
3. Make sure the Turnstile widget allows the serving hostname and that
   `TURNSTILE_HOSTNAMES` matches; Siteverify rejects everything else.
4. Set both secrets, then deploy.

The team currently signs editors in with the Cloudflare identity provider,
limited to members of the Datateknologerna account. To add an editor outside
the account, add a One-time PIN identity provider to the application and add
their address to the policy; no Cloudflare account is needed for them.

## Deploying

Pushes to `main` deploy automatically. The Workers Builds project is attached
to the `albins` Worker with root `/`, production branch `main`, and:

| Setting | Value |
| --- | --- |
| Build command | `pnpm install --frozen-lockfile && pnpm build` |
| Deploy command | `pnpm exec wrangler deploy --config dist/albins/wrangler.json` |

The deploy reads the configuration the Vite plugin writes during the build, so
the deploy step must run in the same workspace after the build. Only `main`
starts a build; pushes to other branches do not deploy.

To deploy by hand from a checkout:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm exec wrangler deploy --config dist/albins/wrangler.json
```

Rolling back the current app is a Worker version rollback, either through the
dashboard or `pnpm exec wrangler rollback --name albins`, or by redeploying the
previous commit through Workers Builds.

The old Payload deployment is gone: its `albins` and `albins-api` Workers were
deleted when the new Worker took the name. The code remains in git history (the
last Payload commit is `e19fd2f`), and the old D1 database `albins` still holds
the pre-cutover data. Restoring that stack means deploying those commits as
Workers again and pointing `albins.app/*` at them; anything written on the new
stack since the cutover lives only in `albins-single-worker`.

`archive.albins.app` is a separate archive Worker and is not part of this app.

## Content and migrations

The new database starts empty. Use a fresh D1 database and never apply these
migrations to the old Payload database.

```sh
pnpm import:songs [source.json] [output.sql]   # validate and sanitize an export
pnpm migrate                                    # local schema
pnpm exec wrangler d1 migrations apply DB --remote
pnpm exec wrangler d1 execute DB --remote --file <import.sql>
```

`pnpm import:songs` preserves song and category ids and both page numbers,
sanitizes lyrics with the same allowlist the editor uses, and refuses to
overwrite an existing output file. Applying an import to a non-empty database
is not supported. `pnpm export:legacy` reads the old API and writes JSON and
SQL; keep those files out of git.

Schema changes:

```sh
pnpm migrate:create --name <name>
```

Check in the generated SQL and metadata. Triggers and seed rows that Drizzle
does not model live in custom migrations, for example
`migrations/0001_revision-triggers.sql`.

To rehearse with synthetic content, pass `tests/demo-songbook.json` to the
import script.

## Security notes

- Turnstile adds friction to bulk download, not confidentiality. Anyone who
  obtains a copy can read it, and the copy does not expire.
- Do not cache `/api/*` at the CDN and do not make the gated responses public.
- If scraping becomes a problem, add an edge rate limit to
  `POST /api/session` and `GET /api/songbook`.
- Keep `wrangler.jsonc`, `.dev.vars` and production exports out of commits.

## History

Until December 2026 the site ran on Payload and Next.js across two Workers, a
separate API and a separate database. This repository replaced that stack with
the single Worker described above, imported the corpus into
the Worker `albins`, and moved the `albins.app/*` route to it. The old Workers
are gone; the old database remains as a data backup.
