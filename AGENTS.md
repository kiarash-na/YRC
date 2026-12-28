<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# YRC — Yas Rise

The Yas Rise running-community website, https://yasrise.run: public site, member area and admin panel. It runs on Next.js 16 (built with vinext) in one Cloudflare Worker, with D1 (data), R2 (route files), Better Auth, Strava login, ImageKit media and Resend email. This file only routes; the facts live in `docs/` ([how the docs work](docs/CONTEXT.md)).

## Where things live

| Path | What it holds |
|---|---|
| `src/app/` | routes: `(marketing)` public, `(auth)` members, `(admin)` admin ([app structure](docs/system/app-structure.md)) |
| `src/db/` | all SQL, and who may read or write ([database](docs/system/database.md)) |
| `src/lib/`, `src/components/` | logic (server actions in `src/lib/actions/`) and UI |
| `worker/` | the Worker's entry: hosts, jobs, test pages ([dev environment](docs/system/dev-environment.md)) |
| `migrations/`, `sample-data/` | the database's tables; invented people for every version but the real one |
| `supabase/` | the old database's schema, for reading only ([supabase/README.md](supabase/README.md)) |
| `tests/`, `e2e/` | Vitest unit and database tests, Playwright specs ([testing](docs/system/testing.md)) |
| `docs/system/` | how each part works, one page per area |
| `docs/backlog/`, `docs/active/`, `docs/done/` | work items: open (owner to-dos included), in progress, shipped |

## Route by task

| If the task touches | Read first |
|---|---|
| running it locally, hosting, domains, env vars | [dev environment](docs/system/dev-environment.md) |
| any UI | [mobile](docs/system/mobile.md), [styling and images](docs/system/styling-and-images.md), [motion and video](docs/system/motion-and-video.md) |
| login, Strava, profiles, member settings | [auth and members](docs/system/auth-and-members.md) |
| tables, SQL, migrations, switches, jobs | [database](docs/system/database.md) |
| events, registration, waitlist, weekly runs, check-in | [events](docs/system/events.md) |
| event emails, reminders | [event emails](docs/system/event-emails.md) |
| `/admin` pages, participants, members, toasts | [admin](docs/system/admin.md) |
| the admin Agent | [admin agent](docs/system/admin-agent.md) |
| image or video boxes, uploads | [site media](docs/system/media.md) |
| the newsletter | [newsletter](docs/system/newsletter.md) |
| the mailboxes (`/admin/mail`), new-mail reminders | [mail](docs/system/mail.md) |
| the Studio, brand guideline, journal admin | [studio](docs/system/studio.md) |
| posting to Instagram | [instagram](docs/system/instagram.md) |
| a cookie, storage key or third-party load | [privacy and cookies](docs/system/privacy-and-cookies.md) |
| SEO, `/terms` | [SEO and legal](docs/system/seo-and-legal.md) |
| tests, CI | [testing](docs/system/testing.md) |
| what's open or was decided before | `docs/backlog/`, `docs/done/` |

## Rules that never bend

- The repo is public: never commit real env values or personal emails ([dev environment](docs/system/dev-environment.md)).
- Every UI change works at 360 px and 390 px, admin and member pages included ([mobile](docs/system/mobile.md)).
- `cn` comes from `@/lib/utils`; ImageKit media goes through `@/components/imagekit` ([styling and images](docs/system/styling-and-images.md)).
- Nothing third-party loads before a user action, and there is no consent banner ([privacy and cookies](docs/system/privacy-and-cookies.md)).
- Registrations and check-ins change only through their functions in `src/db/`, and no SQL stands anywhere else ([database](docs/system/database.md)).
- Never set `YRC_E2E` on a deployment; tests only ever use invented people ([testing](docs/system/testing.md)).
- When code changes a fact, update its one page in `docs/system/` in the same commit; `pnpm docs:check` keeps the links whole.
