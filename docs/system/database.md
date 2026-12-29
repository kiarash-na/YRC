# Database: D1 tables, who may read and write, migrations

- **Cloudflare D1** (SQLite, stored in the EU) holds all data: `yrc` for the site, `yrc-test` with invented people for every other branch ([dev environment](dev-environment.md)).
- Events, journal posts (`posts`) and page copy (`content_blocks`) live in the database.
- **All SQL is in `src/db/`**, one file per area, and nothing there imports from Next.
  - Every function that isn't public takes the actor first: `member(id)`, `{ kind: "admin", id }` or `SERVER` (`access.ts`). It refuses by itself ("Not allowed"), because D1 has no row rules.
  - Never write SQL outside `src/db/`.
- **Registrations and check-ins change only through their functions**: `registerForEvent`, `cancelRegistration`, `checkInWithToken`, the `admin…` ones and `applyStravaJoin`. They count and insert in one statement and do the rest in the same `batch()`, because D1 has no row locks ([events](events.md)). Admin work records the acting admin.
- **Points** are an append-only ledger (`score_entries`) priced by the admin-editable `score_actions`. `admin_adjustment` is a ledger-only action: never priced, and hidden from "how to earn".
- **Times** are text in one form, UTC with six decimals and `Z`; the tables refuse any other (`dbTime`, `src/db/time.ts`). Better Auth's own columns keep its three decimals, so `user` also has columns of ours. Days are Berlin days (`berlinDay`).
- **Limits**: at most 100 values per query (`list()` passes many as one JSON value); a page asks in parallel or in one `batch()`.
- **Migrations**: `migrations/`, applied by `pnpm cf:deploy` before the new version goes live. The running version still works with the database during that time, so a migration only adds. Test it in `tests/db/`, which loads all migrations into a real local D1.
- **Invented data** (`sample-data/`) goes only into `yrc-test` and local databases: about 60 members with `example.test` addresses. No real person, no export.
- **Switches** (`site_switches`): what may leave the Worker. A missing row means off.

  | Switch | Lets out |
  |---|---|
  | `mail` | mails; while it is off they stay in `mail_outbox` and are never sent later |
  | `resend_writes` | changes at Resend: contacts, moving and marking mail, webhooks; with `mail` also broadcasts |
  | `media_writes` | uploads into the media library, and copying its files (nothing leaves us; it is the stop button for new files; "Remove" works either way) |
  | `strava` | everything at Strava, sign-in included |
  | `job_events`, `job_strava_joins`, `job_reminders`, `job_instagram` | one job each |

- **Jobs**: one clock in the Worker (`worker/schedules.ts`, `worker/jobs.ts`), only in the build of `main`: events every 15 minutes (it also drops ended sign-ins and mails kept in `mail_outbox` for more than 7 days), Strava joins 05:05 and 17:05 UTC, reminders 16:00 UTC, the Instagram key 04:40 UTC.
- **From before the move**: `supabase/` keeps the old schema for reading, [tools/move](../../tools/move/README.md) copies the data, and [parity](../parity.md) says what became of every old function and rule.
