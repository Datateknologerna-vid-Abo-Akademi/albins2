#!/usr/bin/env bash
set -euo pipefail

mkdir -p .wrangler
state=$(mktemp -d .wrangler/e2e-XXXXXXXX)
pnpm exec wrangler d1 migrations apply DB --local --persist-to "$state"
pnpm import:songs tests/demo-songbook.json "$state/seed.sql"
pnpm exec wrangler d1 execute DB --local --persist-to "$state" --file "$state/seed.sql"
exec pnpm exec wrangler dev --config dist/albins_single_worker/wrangler.json \
  --ip 127.0.0.1 --port 8789 --persist-to "$state" --show-interactive-dev-session=false \
  --var SESSION_SIGNING_SECRET:local-browser-test-signing-key-not-for-deploy \
  --var TURNSTILE_SITE_KEY:test-widget
