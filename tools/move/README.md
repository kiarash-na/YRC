# The copy program

A small Worker of its own, `yrc-mover`, that brings the data of the old site (Supabase) to the new one (D1 `yrc`, R2 `yrc-files`). It is run by hand and removed after the move.

- It only reads the old side: `GET` on tables, logins and files, and the one `POST` that lists files (`allowed` in `src/supabase.ts`). Everything else is refused before it leaves the Worker.
- Answers hold counts, columns and ids, never contents. Where the key itself is an address (`mail_settings`), they show a fingerprint, and `carry` takes that.
- A table, column or type it doesn't know stops it. A table the service key may not see doesn't show up at all, so compare the list of `schema` with the dashboard once.

## Setting it up

| Secret | What |
|---|---|
| `MOVE_TOKEN` | at least 32 letters, made up for this; without it every answer is 404 |
| `SUPABASE_URL` | the address of the old project |
| `SUPABASE_SECRET_KEY` | its service key |

Build: `pnpm vite build --config tools/move/vite.config.ts`. The result is in `tools/move/.cloudflare/output/`. The migrations of `yrc` have to be applied first.

## Running it

Each command is a `POST` to `/<command>` with the header `x-move-token`, and an order as JSON where it needs one. 409 with `stopped` means: look at it, nothing more was done.

| Command | Order | What it does |
|---|---|---|
| `schema` | | tables, columns, types, number of rows, logins and files of the old side; `problems` must be empty |
| `archive` | | keeps every answer of the old side in `yrc-archive`, byte by byte, with counts and SHA-256, and reads it back; `broken_references` must be empty |
| `load` | `{"stamp"}` | fills the new side from the newest archive (or that one); only when everything there is empty |
| `compare` | `{"stamp"}` | new side against the archive: missing, different, extra, points, waitlists, QR codes, Strava accounts, files, references; `equal` must be `true` |
| `changes` | `{"stamp"}` | old side now against the archive |
| `carry` | `{"table","id"}` | brings one missing row or file; `profiles` brings the Strava account along, and needs its `user` first |
| `empty` | | takes all rows and files out of the new side again |

The usual order: `schema`, `archive`, `load`, `compare`. To start over: `empty`, `archive`, `load`, `compare`.

- `load` and `empty` refuse once `site_switches` has a row `live`, on or off. Write it at the switch.
- `carry` never writes over a row that differs. The one exception is a Strava key that the old side renewed, while the new side still has the one it was given (`changes` lists them as `newer_strava_keys`): add `"take_over": true`.
- Weekly dates the old database opened by itself, and their QR codes, are listed under `made_by_itself` and never carried: the new side opens its own.
- What stays behind, because nobody needs it on the new side:
  - open sessions and one-time codes: everybody signs in once after the switch;
  - password hashes: there are no passwords, and the old side doesn't hand them out;
  - rate limits: they start at zero;
  - the wrong or old Strava numbers in the logins: only `profiles` counts.
- `strava_join_sync_state` is only archived. Our migration makes its row, and copying an old lock would stop the Strava check.

`tests/move/` rehearses all of it with invented data, in the Workers runtime.
