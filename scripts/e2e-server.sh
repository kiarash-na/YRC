#!/usr/bin/env bash
# The site for the browser tests: a local Worker with its own fresh database
# of invented people. Nothing here has a key or reaches the internet.
set -euo pipefail
cd "$(dirname "$0")/.."
port="${E2E_PORT:-3100}"
state=.e2e-state
export LOCAL_APP=1 LOCAL_STATE="$state"
[ -f .dev.vars ] || cp .dev.vars.example .dev.vars
if [ -z "${E2E_SKIP_BUILD:-}" ]; then pnpm build; fi
rm -rf "$state"
database=d0b51e63-0d65-4541-a756-2c276b98daaa
pnpm exec cf d1 migrations apply "$database" --local --persist-to "$state"
pnpm exec cf d1 migrations apply "$database" --local --persist-to "$state" --dir ./sample-data --table sample_data_migrations
# Uploads go straight from the browser, which the tests intercept.
pnpm exec cf d1 migrations apply "$database" --local --persist-to "$state" --dir ./e2e/data --table e2e_data_migrations
exec pnpm exec vite preview --port "$port" --strictPort
