#!/usr/bin/env bash
# Runs on Cloudflare after `pnpm build`. `main` is the real site, every other
# branch the test version (build-target.ts). Invented people only ever go into
# the test database.
set -euo pipefail
if [ "${WORKERS_CI_BRANCH:-}" = main ]; then
  database=12d6dd0c-c791-47fd-b3a4-f53bad22cbae
else
  database=d0b51e63-0d65-4541-a756-2c276b98daaa
fi
if [ -d migrations ]; then cf d1 migrations apply "$database"; fi
if [ "${WORKERS_CI_BRANCH:-}" != main ] && [ -d sample-data ]; then
  cf d1 migrations apply "$database" --dir ./sample-data --table sample_data_migrations
fi
cf deploy --prebuilt --no-provision
