# YRC — Yas Rise

The website of Yas Rise, a running community: https://yasrise.run. It has a public site (events, weekly runs, journal, community), a member area (Strava or email login, registration, check-in, points) and an admin panel to run events from a phone.

Built with Next.js 16 (App Router) and Resend, and running in one Cloudflare Worker (D1, R2, Images), published from `main`.

## Run it

```bash
pnpm install
```

```bash
pnpm dev:https
```

This serves https://localhost:3001. It needs a self-signed cert in `certificates/` and a `.env.local` filled from `.env.example`; see [dev environment](docs/system/dev-environment.md).

```bash
pnpm test:all
```

That runs lint, the docs link check, typecheck, unit tests and e2e ([testing](docs/system/testing.md)).

## Find your way

- [AGENTS.md](AGENTS.md): the map of the project, for people and coding agents alike.
- [docs/](docs/CONTEXT.md): how each part works (`docs/system/`) plus open and finished work.
- [supabase/README.md](supabase/README.md): the old database, for reading only.
