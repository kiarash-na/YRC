# Dev environment and hosting: running YRC, deploying it, keeping secrets out

YRC is the Yas Rise running-community website: Next.js (App Router) built with vinext for one Cloudflare Worker, shadcn/ui + Tailwind, data on D1, photos, videos and files on R2, email through Resend.

## Local

- Copy `.dev.vars.example` to `.dev.vars`, then `LOCAL_APP=1 pnpm build`, and start `pnpm start` (http://localhost:3000). `pnpm dev` runs the dev server.
- The local database is empty until its migrations and the invented data are loaded; `scripts/e2e-server.sh` does all of it in one go on port 3100, in its own folder `.e2e-state`.
- `/test` signs you in as an invented person and `/test/outbox` shows the mails that would have been sent (`worker/test-tools.ts`).
- Workers AI has no local version: without the test mode the Agent doesn't answer locally.
- `dev` and `build` first run `scripts/vendor-maplibre-worker.mjs` (see [privacy and cookies](privacy-and-cookies.md)).

## Hosting

- One Worker for the real site, `yrc`, and one for the test version, `yrc-test`, from the same code. Cloudflare builds pushes to `main` and to the connected test branch (`pnpm build`, then `pnpm cf:deploy`). `WORKERS_CI_BRANCH` decides what a build is (`build-target.ts`):

  | Build from | Worker | Database, files | Clock | Test pages |
  |---|---|---|---|---|
  | `main` | `yrc` | `yrc`, `yrc-files`, `yrc-media` | yes | not in the build |
  | anything else | `yrc-test` | `yrc-test`, `yrc-test-files`, `yrc-test-media` | no | behind Cloudflare's login |

- `scripts/deploy.sh` applies the migrations, the invented data (never on `main`), then deploys what was built. Never use `vinext-cloudflare deploy`.
- Settings of both: `cloudflare.config.ts`. Each has its own secrets.
- The test version's address is in its `TEST_SITE_URL` and in the Cloudflare dashboard (Worker `yrc-test`), not here: it contains the account's name.
- **https://yasrise.run** is the one canonical origin (`src/lib/site.ts`). The site counts as the real one only in the build of `main` and on that host; every other host is `noindex`.
- **Page cache**: public pages are kept at the edge for their `revalidate` time. The cache doesn't know the host, so host rules are set after it (`worker/for-host.ts`). A new version starts with an empty cache. Clearing it is limited to 5 times a minute for the whole account: at most once per action. While a new version spreads (up to 90 seconds) `worker/between-versions.ts` makes a page itself when the cache still belongs to the old version.
- Headers of files are in `public/_headers`, of pages in `next.config.ts`.

## Env vars and secrets

- Secrets are set on the Worker, never in the repo. `.env.example` lists every name. The ones in `OPTIONAL_SECRETS` (`vite.config.ts`) stay undeclared, so the Worker starts without them.
- A `NEXT_PUBLIC_…` value is written into the build: it belongs in `next.config.ts`, not on the Worker.
- Data that names a person (the mailboxes' reminder address, admin seats, the legal notice's contact facts) goes in the database, never in code.
- **This repo is public**: never commit real env values, personal emails, account numbers or `workers.dev` addresses.
