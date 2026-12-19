# Tests

The project's test documentation: unit tests, end-to-end tests, database
tests, coverage and CI. Unit and e2e run without model tokens and without
uploading anything; e2e reads the live database but never writes to it; the
database tests always roll back. Run them before merging to `main`.

```bash
pnpm test           # unit (Vitest), ~2 s
pnpm test:coverage  # unit + coverage report → test-results/coverage/index.html
pnpm typecheck      # next typegen && tsc --noEmit
pnpm test:e2e       # end-to-end (Playwright), builds the app first (~1–3 min)
E2E_SKIP_BUILD=1 pnpm test:e2e   # reuse the existing .next build
pnpm test:e2e e2e/smoke.spec.ts  # one spec
pnpm test:all       # lint + docs links + typecheck + unit + e2e (what CI runs, in one go)
pnpm test:db        # database tests on the linked Supabase project (rolled back)
```

| Suite | Where | Needs | In CI |
|---|---|---|---|
| Unit | `tests/*.test.ts` | nothing | every push / PR |
| End to end | `e2e/*.spec.ts` | Supabase env (reads live data) | when the secrets are set |
| Database | `supabase/tests/*.test.sql` | `SUPABASE_ACCESS_TOKEN` | manual run only |

## Unit — `tests/`

Pure logic only: no Next runtime, no network, no database. Modules that
import `server-only` or a Supabase client mock them (`vi.mock`); modules that
read env at import (`site.ts`, `e2e.ts`) are re-imported per case with
`vi.stubEnv` + `vi.resetModules()` and restored afterwards.

- `agent-loop.test.ts`: the Agent's tool loop (`src/lib/agent/loop.ts`) on a
  play-back mock model. It covers:
  - read tools run straight away; mutating tools pause;
  - approve, decline and partial approval;
  - tool errors, unknown or invalid tool calls, the step limit, model failures
    and resume rules;
  - `prepare` checks sending invalid changes back to the model, replying
    instead of deciding, transcript repair, empty and cut-off steps, repeated
    call ids, the time budget, and the retry without pictures.
- `agent-event-input.test.ts`: the Agent's event input rules
  (`event-input.ts`: formats, every column check, gallery edits, issues),
  attachments, the vision parts, date labels and the system prompt's calendar.
- `agent-tools.test.ts`: the tools against a fake Supabase client, including
  event drafts and edits (`prepare` previews, slug and series checks, media
  checks, weekly propagation, duplicate as a one-off).
- `agent-models.test.ts`: the model allowlist (Claude Haiku, Gemini Flash and
  DeepSeek via the AI Gateway) and the scripted e2e model.
- `event-template.test.ts`: the event page Markdown patterns (kicker,
  timeline, checklist, sign-off) rendered through `EventDetailsBody`, raw
  HTML dropped from bodies, and `normalizeEventGallery`.
- `participants.test.ts`, `csv.test.ts`, `action-result.test.ts`: participant
  lists, waitlist positions and counts; CSV export (formula-injection
  escaping); admin action results and DB error messages.
- `weekly.test.ts`, `event-lists.test.ts`: week labels, `splitWeekly` (series
  folding, the six-week cap, edge cases), `toEventSummary`, journal tags.
- `event-media.test.ts`, `event-media-shapes.test.ts`: slideshow orientation
  (`pickSlides`) and the PNG/JPEG header reader (`imageRatio`), including
  truncated and hostile bytes.
- `site-media.test.ts`, `site-media-validation.test.ts`: every slot's
  defaults fit it; `normalizeSlotItems` (paths, counts, every optional field)
  and `withMedia`.
- `safe-next.test.ts`: the open-redirect guard — `//host`, `/\host`,
  absolute and scheme URLs, control characters and whitespace, encoded tricks;
  the result never resolves to another origin.
- `gpx.test.ts`: GPX parsing (track vs route points, attribute forms,
  invalid/blank/out-of-range coordinates, malformed input), linear time on a
  broken 4 MB upload, simplification to ≤ 1500 points, great-circle length.
- `ics.test.ts`: the calendar file — all-day vs timed (Europe/Berlin
  wall-clock), month/year/leap-day rollover, RFC 5545 escaping (no property
  injection through CR/LF), 75-octet folding that never splits a character.
- `newsletter-template.test.ts`: the newsletter renderer — paragraphs,
  headings, lists, links; HTML escaping and a structural XSS check (only
  whitelisted tags, every `<a>` exactly `href` + `style`); the plain-text
  source round trip.
- `site.test.ts`: canonical origin and indexability — Vercel production yes,
  Vercel previews never (even with the production URL); off Vercel only the
  exact production origin is indexable (never localhost).
- `e2e-mode.test.ts`: test-mode gating — needs `YRC_E2E=1` and a ≥ 24-char
  secret, off on any Vercel deployment and on the production origin; the
  cookie check compares fixed-length SHA-256 digests with `timingSafeEqual`.
- `content-shared.test.ts`: categories, `mediaTypeOf`, gallery
  normalisation edge cases, date/week formatting, `routeGpxUrl`.
- `cn.test.ts`: every `--text-*` token in `globals.css` merges as a font size
  in the project `cn` (fails if a new token isn't added to `src/lib/utils.ts`).

### Coverage

`pnpm test:coverage` runs the unit tests with V8 coverage over `src/lib/**`
and writes a text summary plus an HTML report to `test-results/coverage/`
(ignored by git and ESLint; `pnpm test:e2e` clears `test-results/`). It is a
report, not a gate: there are no thresholds. The pure libraries above are at
or near 100 %; DB loaders, server actions and Agent tools are covered by the
e2e and database tests instead.

## End to end — `e2e/`

`playwright.config.ts` starts `next start` on port 3100 (`E2E_PORT`
overrides it) with **test mode** on (`YRC_E2E=1` + `YRC_E2E_SECRET`; see
`src/lib/e2e.ts`):

- **Admin access:** a browser carrying the cookie `yrc-e2e=<secret>` is let in
  as a fixed test admin. Without the cookie, `/admin` still redirects to login
  (tested).
- **Agent:** runs on a scripted mock model
  (`src/lib/agent/e2e-fixtures.ts`) with in-memory `list_events` /
  `create_event` / `update_event` tools (the drafts go through the real
  `event-input.ts` checks), the real mail tools on the in-memory mailbox
  (`src/lib/mail-fixtures.ts`) and the real journal / design tools, whose
  writes are dry runs in test mode. A GPX attached in the chat gets a made-up
  path and is never stored; a voice note gets a fixed transcript. Nothing
  reaches the database, Resend, Instagram or the AI Gateway. The config also
  blanks `VERCEL_AI_GATEWAY` for the server.
- **ImageKit:** the server signs with dummy keys and the browser's upload
  request is intercepted, so nothing is uploaded.
- **Data:** pages render the database the env points at (the live one
  locally), read-only. Specs never submit a real form; anything that would
  write is mocked or intercepted.
- **Site URL:** `NEXT_PUBLIC_SITE_URL` must be a local origin at build time
  (it is inlined) — test mode refuses the production origin.
- A machine with a pre-installed Chromium of another revision points
  Playwright at it with `PW_CHROMIUM_PATH=/path/to/chromium`.

| Spec | Covers |
|---|---|
| `smoke.spec.ts` | every public page (`/`, `/events`, `/events/past`, `/events/all`, `/journal`, `/community`, `/about`, `/login`, one event and one journal post found on the listings, `/terms` once it exists) returns 200 with a main landmark, one h1 and no console errors of our own; the event's `.ics`; unknown page → 404; no sideways scroll at 390 px; `/sitemap.xml`; `/robots.txt` disallows everything off production; `/admin`, `/admin/events`, `/profile` redirect to `/login?next=…` without a session; `/admin`, `/admin/events`, `/admin/members`, `/admin/scoring`, `/admin/newsletter`, `/admin/mail`, `/admin/journal` (+ `/new`), `/admin/studio`, `/admin/brand` render their heading for the test admin and don't scroll sideways at 360 and 390 px; the Studio preview is a PNG from the render route that follows the fields, broken designs and strangers are refused; the brand page's sections and template samples |
| `agent.spec.ts` | read tool without confirmation, confirm, cancel, approve one of two, model picker reaches the server and is remembered, model error recovery, New chat, a photo and a GPX attached as chips, a dump drafted as an event card and created on Confirm, a reply revising the draft (the first shown as not run), an invalid draft going back to the model, an edit's before/after card, a lost answer after Confirm (no second Confirm), an unsent message back in the composer, mail read and a reply sent on Confirm, a journal draft card, a poster card with its rendered image, all cards at 360 and 390 px, admin guard without the cookie |
| `media-upload.spec.ts` | event cover upload (signed fields sent, private key never sent, path and preview filled), non-image rejected, ImageKit error, typing a path by hand; gallery editor: upload into the list, add by path / caption / poster / reorder / remove, non-ImageKit path rejected, new events start from the template body |
| `terms.spec.ts` | `/terms`: the four sections and their headings, table-of-contents links and jumps (mouse and keyboard), footer legal links, the login page's terms / privacy / cookies links and the member pages' legal row |
| `cookie-notice.spec.ts` | the cookie note: hidden until the first scroll, then bottom-left; under the open menu on phones; its links; "Got it" survives a reload and other pages; keyboard dismissal moves focus to main; expired / garbage / other-version entries bring it back; never on `/terms`; at 1280 px it sits right of an event page's sticky aside and leaves Register uncovered |
| `third-party-loads.spec.ts` | anonymous pages set no cookies and contact no WhatsApp / Strava / Google / unpkg host before a click; member photos come from `/avatar`; the footer's Join YRC links go to `/login` and its WhatsApp link opens the community in a new tab; an upcoming event page has Contact organiser and the WhatsApp card; the route map contacts CARTO only on approach and loads its worker from `/vendor/` |

The smoke spec asserts only status, landmarks and headings — page details
belong in feature specs. Its console check ignores messages logged from other
origins (ImageKit can 302/500 for a minute while it first builds a video
variant; map tiles) and the patterns in `KNOWN_NOISE`; add a
pattern there, with a reason, rather than loosening the check. On an empty
database (CI without data) the event/journal detail checks skip themselves.

### Scripted model

The mock model's reply depends on the latest message. To test a new Agent
behaviour, add a rule in `respond()` in `src/lib/agent/e2e-fixtures.ts`.

| Message contains | Mock does |
|---|---|
| `upcoming` / `list events` | calls `list_events` |
| `event called "X"` | calls `create_event` (needs confirmation) |
| `two changes` | two `create_event` calls in one step |
| `which model` | replies `Running on <model id>.` |
| `crash` | the model call throws |

### Safety

Test mode is off unless `YRC_E2E=1` **and** a ≥ 24-character
`YRC_E2E_SECRET` are set on the server. It is also always off on the
production site (Vercel production or yasrise.run) and on any Vercel
deployment, whatever is set. Never set these variables on Vercel.

## Database — `supabase/tests/`

`pnpm test:db` (`scripts/test-db.mjs`) sends each `*.test.sql` file to the
linked project through the Supabase Management API. Each file is one `DO`
block that always ends by raising an exception (`TESTS PASSED` /
`TESTS FAILED` + a log), so everything it did is rolled back — it is safe on
the live database. It needs `SUPABASE_ACCESS_TOKEN` (a personal access
token); the project ref comes from `.mcp.json` unless `SUPABASE_PROJECT_REF`
is set. Without the token it skips locally (and fails under `CI=1`).

Try a migration before applying it, inside the same aborted transaction:

```bash
pnpm test:db -- --dry-run-migration supabase/migrations/00xx_name.sql
```

## CI — `.github/workflows/ci.yml`

Runs on every push (any branch), every pull request, and on demand
(Actions → CI → Run workflow). Node 24 (Vercel's current LTS; `package.json`
only requires ≥ 22), pnpm from `packageManager`, pnpm store cached.

| Job | Steps | Secrets |
|---|---|---|
| `check` | `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm docs:check`, `pnpm typecheck`, `pnpm test` | none |
| `build` | `pnpm build` with no env at all (the data loaders return nothing; this proves the app compiles) | none |
| `e2e` | Playwright install, `pnpm test:e2e` (build + all specs in test mode), report uploaded on failure | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`; optional `NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT` |
| `db` | `node scripts/test-db.mjs` — manual runs only | `SUPABASE_ACCESS_TOKEN`; optional variable `SUPABASE_PROJECT_REF` |

Jobs whose secrets are missing skip with a notice (forks never get secrets),
so CI is green on a fresh clone. Add secrets under Settings → Secrets and
variables → Actions. Notes before adding them:

- The e2e job reads the database the secrets point at, with the service-role
  key, on every push. The specs never write, but anyone who can push a
  workflow change can use the key — prefer a staging Supabase project, or put
  the secrets in a protected GitHub Environment.
- `SUPABASE_ACCESS_TOKEN` is account-wide; that's why the `db` job only runs
  when started by hand.
- Secrets are never printed: the workflow only checks whether they are set.
