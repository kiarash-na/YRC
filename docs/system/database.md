# Database: Supabase tables, RPC-only writes, migrations and DB tests

- **Supabase** holds all data. The tables, the setup steps and the edge function are in [supabase/README.md](../../supabase/README.md).
- Events, journal posts (`posts`) and page copy (`content_blocks`) all live in the DB; the old MDX/data files are retired.
- **Migrations**:
  - 0001–0008 were applied by hand in the SQL editor, so the remote history starts at 0009. That's expected.
  - 0014–0020 are applied. 0016 drops the legacy direct insert into registrations. 0019 makes waitlist moves fair and re-arms reminders when an event's date changes. 0020 adds `mail_settings` and `mail_notifications` ([mail](mail.md)), `studio_designs` and `instagram_connection` ([studio](studio.md), [instagram](instagram.md)), all service-role only, and `posts.status` (drafts; the public reads published posts only) and `posts.event_id`.
  - 0021 adds the Strava join sync ([events](events.md), Strava club event joins): `event_registrations.via_strava`, the service-role tables `strava_join_sync`, `strava_event_joins` and `strava_join_sync_state`, `pg_net`, and the job `yrc-strava-joins`. The job's secret lives in the vault (`strava_joins_cron`), set by hand and never in the repo.
  - 0022 runs `yrc-strava-joins` twice a day (05:05 and 17:05 UTC) and adds `mail_settings.signature` ([mail](mail.md)).
  - A new migration gets a DB test first: `pnpm test:db -- --dry-run-migration <file>` runs it inside a rolled-back transaction.
- **Writes go through RPCs, never direct table writes**:
  - Registration: `register_for_event` / `cancel_registration`, with the member's own session ([events](events.md)).
  - Check-ins: `check_in_with_token` only.
  - Strava joins: `strava_apply_join` only (service role), for members who turned the sync on.
  - Admin participant work goes through service-role-only RPCs that record the acting admin (`added_by`, `checked_in_by`, `score_entries.created_by/note`). The RPCs: `admin_register_member`, `admin_cancel_registration`, `admin_set_registration_status`, `admin_check_in`, `admin_undo_check_in`, `admin_adjust_points` and `admin_members()`.
  - Counts per event come from the service-role view `event_participant_counts`.
- **Points** are an append-only ledger (`score_entries`) priced by the admin-editable `score_actions` table. `admin_adjustment` is a ledger-only score action (`isLedgerOnlyAction`, DB constraint 0018): never priced, and hidden from "how to earn".
- **Cron**: the pg_cron jobs `yrc-event-lifecycle` ([events](events.md), Lifecycle) and `yrc-strava-joins` ([events](events.md), Strava club event joins).
- **DB tests**: `pnpm test:db` runs `supabase/tests/*.sql` against the live project, always rolled back ([testing](testing.md)).
- **The move to Cloudflare** (in progress): the new tables are in `migrations/`, all queries in `src/db/`, invented data for the test version in `sample-data/`, and the program that copies the real data in [tools/move](../../tools/move/README.md).
