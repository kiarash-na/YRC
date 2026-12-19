# Dev environment and hosting: running YRC, deploying it, keeping secrets out

YRC is the Yas Rise running-community website: Next.js (App Router) with shadcn/ui + Tailwind, data and auth on Supabase, media on ImageKit, email through Resend.

## Local

- Local dev runs on **HTTPS at https://localhost:3001** (`pnpm dev:https`, self-signed cert in `certificates/`, gitignored: regenerate it with openssl if it's missing).
- `NEXT_PUBLIC_SITE_URL` in `.env.local` must match that origin so magic-link redirects land correctly.
- `https://localhost:3001/auth/confirm` must be allow-listed in Supabase Auth redirect URLs for local email login to work. The live allow list is `https://yasrise.run/**` plus `https://localhost:3001/**`.
- `dev` and `build` first run `scripts/vendor-maplibre-worker.mjs` (see [privacy and cookies](privacy-and-cookies.md)).
- The owner's local workspace: /home/parisadaliliyan/projects/yrc/

## Hosting and domain

- Hosting is **Vercel only**. The Dokploy preview at yrc-dev.kiarash.online was retired in Dec 2026: no Dockerfile, no `output: "standalone"`.
- Pushing `main` deploys production on Vercel through GitHub; it's live about a minute later. Work on a branch (the owner's is `Devp`). Vercel's Build Command stays the default (`pnpm run build`), so the MapLibre worker gets vendored.
- **https://yasrise.run** is the one canonical origin (`src/lib/site.ts`). `www.yasrise.run` redirects to it: Vercel → Domains holds that redirect (307 today), and DNS for the zone is on Cloudflare. `next.config.ts` redirects the www host as well (308), as a safety net. Open item: [www domain](../backlog/04-www-domain.md).

## Env vars and secrets

- Env vars (ImageKit endpoint/keys, Supabase, Strava, Resend, AI Gateway, cron secret, the Instagram app) live in Vercel and `.env.local`, never in the repo. `.env.example` lists every variable.
- Data that names a person (the mailboxes' reminder address, admin seats) goes in the database, never in code.
- **This repo is public**: never commit real env values or personal emails.
