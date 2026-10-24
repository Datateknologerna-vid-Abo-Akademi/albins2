# Albins v2

The lightweight stack for the Albins songbook. It lives beside the current
Next.js deployment until cutover. Nothing here is deployed yet.

## What this replaces

- The public frontend becomes a static Vite and React Router SPA. A page request
  is served by Workers Static Assets and never invokes a Worker.
- The admin becomes a static React SPA plus a small Hono, Drizzle and D1 API
  Worker. Only `/api/*` runs the Worker.
- The public API becomes its own small Worker: `POST /api/unlock`,
  `GET|HEAD /api/songbook` and the legacy `POST /api/session`.
- The content stays in D1 and keeps the existing public response contract,
  Turnstile gate, HMAC session token and `/song/:id` URLs.

## Layout

```
v2/packages/admin/          internal admin packages
                            (kernel, contracts, core, db-drizzle, auth,
                            richtext, admin-react, admin-theme, admin-content)
v2/apps/public/             public SPA (Vite, React 19, React Router)
v2/apps/api/                public API Worker
v2/apps/admin/              admin API Worker
v2/apps/admin/web/          admin SPA (Vite, TanStack Router and Query)
v2/scripts/                 seed SQL generator and byte parity check
```

The packages under `v2/packages/admin` are internal to this repository. They are
not published, versioned or maintained as a separate product.

## Deployment shape at cutover

```
albins.app/*                 albins-v2-web      static public SPA
albins.app/api/unlock*       albins-v2-api      public API
albins.app/api/songbook*     albins-v2-api
albins.app/api/session*      albins-v2-api
admin.<domain>/*             albins-v2-admin    admin SPA
admin.<domain>/api/*         albins-v2-admin    admin JSON API, auth, setup
D1 albins-v2                 songbooks, categories, songs, admin auth tables
```

The admin SPA runs at the root of its own hostname. The admin base path is
normalized to `/admin` in metadata but nothing reads it; the router base path
is `/`.

## Content tables

The table and column names match the current public read path, so the API query
only needed a new D1 binding.

```
songbooks  id INTEGER PK AUTOINCREMENT, name TEXT NOT NULL,
           created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL

categories id INTEGER PK AUTOINCREMENT, name TEXT NOT NULL, "order" INTEGER,
           songbook_id INTEGER NOT NULL REFERENCES songbooks(id),
           created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL

songs      id INTEGER PK AUTOINCREMENT, title TEXT NOT NULL, melody TEXT,
           author TEXT, content_html TEXT, page_number INTEGER,
           negative_page_number INTEGER, "order" INTEGER,
           category_id INTEGER NOT NULL REFERENCES categories(id),
           created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
```

Indexes: `songs_category_idx(songs.category_id)` and
`categories_songbook_idx(categories.songbook_id)`.

There is one songbook, id 1. It is not an admin resource; the category resource
hides `songbookId` and sets it to 1. Lyrics live in `content_html` and are
sanitized on every admin write.

## Admin resources

- `songs`: list title, page, order and updated time; search title, author and
  melody; filter by category; edit with the rich text lyrics widget.
- `categories`: list name, order and updated time; create and edit.
- `users` and `roles`: provided by the auth plugin.
- Permissions: `songs.read/create/update/delete` and
  `categories.read/create/update/delete`. The first user is a superuser; create
  an editor role in the admin.

## Local development

Public API on 8787, admin Worker on 8788. The SPAs run on 5174 and 5173.

```sh
cd v2
pnpm install
pnpm build

pnpm db:generate
cd apps/admin
pnpm exec wrangler d1 migrations apply albins-v2 --local --persist-to ../../.wrangler/dev-state
pnpm exec wrangler d1 execute albins-v2 --local --persist-to ../../.wrangler/dev-state \
  --file=../../scripts/out/seed.sql
```

Generate the seed SQL with `pnpm seed:sql` from `v2` before applying it. The
generator reads `.migration/songbook-reference.json`, the read-only export
already used by the current deployment. Run the API and admin Workers with the
same persist directory:

```sh
cd apps/api
pnpm exec wrangler dev --port 8787 --persist-to ../../.wrangler/dev-state

cd ../admin
pnpm exec wrangler dev --port 8788 --persist-to ../../.wrangler/dev-state
```

Then `pnpm --filter @albins/public dev` (5174, proxies `/api` to 8787) and
`pnpm --filter @albins/admin-web dev` (5173, proxies `/api` to 8788).

The admin needs `SETUP_TOKEN` in `apps/admin/.dev.vars`. The API needs
`SESSION_SIGNING_SECRET` and `TURNSTILE_SECRET` in `apps/api/.dev.vars`. Both
files are gitignored. The setup script creates the first administrator:

```sh
cd apps/admin
pnpm setup -- --base-url http://127.0.0.1:8788
```

## Verification

```sh
cd v2
pnpm typecheck
pnpm build
pnpm seed:sql

cd apps/admin && pnpm exec wrangler deploy --dry-run
cd ../api && pnpm exec wrangler deploy --dry-run
cd ../public && pnpm exec wrangler deploy --dry-run
```

The public response must stay byte-identical to the reference snapshot:

```sh
cd v2
pnpm check:parity
```

Expected: 223,730 bytes, md5 `d066dc717111f591618a4afc54d032f1`. The script
mints a token from the local API secret when `TOKEN` is not set.


## Cutover

1. Create the remote `albins-v2` D1 database and put its id in
   `apps/admin/wrangler.jsonc` and `apps/api/wrangler.jsonc`.
2. Build both SPAs, apply the migrations remotely, then run `seed.sql` against
   the new database.
3. Set `SETUP_TOKEN` on the admin Worker and `SESSION_SIGNING_SECRET` and
   `TURNSTILE_SECRET` on the API Worker. Use the same signing secret as the
   current deployment if existing session tokens should keep working.
4. Deploy `albins-v2-web`, `albins-v2-api` and `albins-v2-admin`.
5. Create the first administrator through `/api/setup`, sign in, create an
   editor role and verify a song edit.
6. Attach the routes, point the admin hostname at `albins-v2-admin`, and put
   Cloudflare Access in front of the admin host.
7. Verify parity, the song pages, the service worker and the admin list and
   save paths. Keep the old Worker and database for rollback until the new
   deployment is stable.

## Known gaps

- No password reset, MFA or audit log in the admin yet. Cloudflare Access in
  front of the admin host and a small reset script are the mitigation.
- The first admin is created through the setup token; old admin users do not
  carry over.
- The lyrics editor was round-trip tested against the reference HTML and
  preserved it byte for byte on a sample. Spot-check a few long songs before
  cutover.
- No media, mail, jobs, page builder, navigation or localization. This app does
  not use them.
- The admin build warns about the lazy 158 KiB gzip rich text chunk. It is
  loaded only when a song form opens.
