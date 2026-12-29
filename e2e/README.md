# Tests

The project's test documentation: unit and database tests, browser tests,
coverage and CI. Nothing here has a key, reaches a real service or sees a real
person. Run them before merging to `main`.

```bash
pnpm test           # unit + database (Vitest), ~40 s
pnpm test --shard=1/2   # half of it; run both halves side by side to be quicker
pnpm test:coverage  # the same + a report → test-results/coverage/index.html
pnpm typecheck      # Worker types, vinext typegen, tsc --noEmit
pnpm test:e2e       # browser (Playwright), builds the app first (~2–3 min)
E2E_SKIP_BUILD=1 pnpm test:e2e   # reuse the last build made for these tests
pnpm test:e2e e2e/smoke.spec.ts  # one spec
pnpm test:all       # lint + docs links + typecheck + unit + e2e, in one go
```

| Suite | Where | In CI |
|---|---|---|
| Unit | `tests/*.test.ts` | every push / PR |
| Database and Worker | `tests/db/*.test.ts` | every push / PR |
| Copy program | `tests/move/` | every push / PR |
| Browser | `e2e/*.spec.ts` | by hand |

## Unit — `tests/`

Pure logic: no Next runtime, no network. Modules that read env at import (`site.ts`, `e2e.ts`) are re-imported per case with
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
- `agent-models.test.ts`: the scripted model of the browser tests.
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
- `site.test.ts`: the canonical origin, and that only the build of `main` on
  yasrise.run may be indexed.
- `e2e-mode.test.ts`: test-mode gating — needs `YRC_E2E=1` and a ≥ 24-char
  secret, off in every published build; the cookie check compares
  fixed-length SHA-256 digests with `timingSafeEqual`.
- `content-shared.test.ts`: categories, `mediaTypeOf`, gallery
  normalisation edge cases, date/week formatting, `routeGpxUrl`.
- `cn.test.ts`: every `--text-*` token in `globals.css` merges as a font size
  in the project `cn` (fails if a new token isn't added to `src/lib/utils.ts`).

## Database and Worker — `tests/db/`

Each file starts a real local D1 with all migrations (`tests/helpers/db.ts`,
Miniflare), so they test the SQL that runs in production. Services are
answered by a stubbed `fetch`, which also proves that nothing is asked while a
switch is off. [docs/parity.md](../docs/parity.md) lists which file proves
what. `tests/move/` rehearses the copy of the old database, faults included.

### Coverage

`pnpm test:coverage` runs the unit tests with V8 coverage over `src/lib/**`
and writes a text summary plus an HTML report to `test-results/coverage/`
(ignored by git and ESLint; `pnpm test:e2e` clears `test-results/`). It is a
report, not a gate: there are no thresholds. The pure libraries above are at
or near 100 %; DB loaders, server actions and Agent tools are covered by the
e2e and database tests instead.

## End to end — `e2e/`

`playwright.config.ts` starts `scripts/e2e-server.sh`: a build with
`LOCAL_APP=1`, a fresh local database with `migrations/`, `sample-data/` and
`e2e/data/`, and the Worker on port 3100 (`E2E_PORT` overrides it), with
**test mode** on (`YRC_E2E=1` + `YRC_E2E_SECRET`; see `src/lib/e2e.ts`):

- **Members:** `POST /test/sign-in` signs an invented person in, and
  `/test/outbox` holds the mails (`worker/test-tools.ts`). Each test uses its
  own person, so the order doesn't matter.
- **Admin access:** a browser carrying the cookie `yrc-e2e=<secret>` is let in
  as a fixed test admin. Without the cookie, `/admin` still redirects to login
  (tested).
- **Agent:** runs on a scripted mock model
  (`src/lib/agent/e2e-fixtures.ts`) with in-memory `list_events` /
  `create_event` / `update_event` tools (the drafts go through the real
  `event-input.ts` checks), the real mail tools on the in-memory mailbox
  (`src/lib/mail-fixtures.ts`) and the real journal / design tools, whose
  writes are dry runs in test mode. A GPX attached in the chat gets a made-up
  path and is never stored; a voice note gets a fixed transcript.
- **Media:** uploads go the real way into the server's own local bucket. It
  starts empty: photos get a drawn stand-in, clips a 404 (`isMissingClip`).
- A machine with a pre-installed Chromium of another revision points
  Playwright at it with `PW_CHROMIUM_PATH=/path/to/chromium`.

| Spec | Covers |
|---|---|
| `smoke.spec.ts` | every public page (`/`, `/events`, `/events/past`, `/events/all`, `/journal`, `/community`, `/about`, `/login`, one event and one journal post found on the listings, `/terms` once it exists) returns 200 with a main landmark, one h1 and no console errors of our own; the event's `.ics`; unknown page → 404; no sideways scroll at 390 px; `/sitemap.xml`; `/robots.txt` disallows everything off production; `/admin`, `/admin/events`, `/profile` redirect to `/login?next=…` without a session; `/admin`, `/admin/events`, `/admin/members`, `/admin/scoring`, `/admin/newsletter`, `/admin/mail`, `/admin/journal` (+ `/new`), `/admin/studio`, `/admin/brand` render their heading for the test admin and don't scroll sideways at 360 and 390 px; the Studio preview is a PNG from the render route that follows the fields, broken designs and strangers are refused; the brand page's sections and template samples |
| `members.spec.ts` | sign-in by a mailed link (once, on one device or another); register and give the place back; the first of the waitlist moves up and gets a mail; check-in with the QR code; a guest comes back to it after signing in; a Strava-only member confirms an address; deleting an account; members get a 404 for `/admin`; the member and admin pages with real rows at 360, 390 and 1280 px |
| `agent.spec.ts` | read tool without confirmation, confirm, cancel, approve one of two, model error recovery, New chat, a photo and a GPX attached as chips, Word and PDF files of 4 MB, a dump drafted as an event card and created on Confirm, a reply revising the draft (the first shown as not run), an invalid draft going back to the model, an edit's before/after card, a lost answer after Confirm (no second Confirm), an unsent message back in the composer, mail read and a reply sent on Confirm, a journal draft card, a poster card with its rendered image, all cards at 360 and 390 px, admin guard without the cookie |
| `media-upload.spec.ts` | event cover upload (path and preview filled), non-image rejected, a file that only pretends refused by the server, strangers refused, a clip whole and in parts without its place, typing a path by hand; gallery editor: upload into the list, add by path / caption / poster / reorder / remove, other paths rejected, new events start from the template body; choosing from the library at 360 and 1280 px, in the cover field too; copying a path; removing a file, and the refusal while it is used |
| `terms.spec.ts` | `/terms`: the four sections and their headings, table-of-contents links and jumps (mouse and keyboard), footer legal links, the login page's terms / privacy / cookies links and the member pages' legal row |
| `cookie-notice.spec.ts` | the cookie note: hidden until the first scroll, then bottom-left; under the open menu on phones; its links; "Got it" survives a reload and other pages; keyboard dismissal moves focus to main; expired / garbage / other-version entries bring it back; never on `/terms`; at 1280 px it sits right of an event page's sticky aside and leaves Register uncovered |
| `third-party-loads.spec.ts` | anonymous pages set no cookies and contact no WhatsApp / Strava / Google / unpkg host before a click; Turnstile loads only once a form is touched; member photos come from `/avatar`; the footer's Join YRC links go to `/login` and its WhatsApp link opens the community in a new tab; an upcoming event page has Contact organiser and the WhatsApp card; the route map contacts CARTO only on approach and loads its worker from `/vendor/` |

The smoke spec asserts only status, landmarks and headings — page details
belong in feature specs. Its console check ignores messages logged from other
origins (map tiles), missing clips and the patterns in `KNOWN_NOISE`; add a
pattern there, with a reason, rather than loosening the check.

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

Test mode is off unless `YRC_E2E=1` **and** a ≥ 24-character `YRC_E2E_SECRET`
were set when a `LOCAL_APP=1` build was made. A published build doesn't
contain it, whatever is set.

## CI — `.github/workflows/ci.yml`

Runs on every push (any branch), every pull request, and on demand
(Actions → CI → Run workflow). Node 24 (`package.json` only requires ≥ 22),
pnpm from `packageManager`, pnpm store cached. No job needs a secret.

| Job | Steps |
|---|---|
| `check` | `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm docs:check`, `pnpm typecheck`, `pnpm test` |
| `build` | `pnpm build` with no env at all; this proves the app compiles |
