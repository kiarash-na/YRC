# Testing and CI: what to run, what each suite covers, the rules for test mode

How to run each suite, the env it needs and the CI setup: [e2e/README.md](../../e2e/README.md).

## Commands

| Command | What it checks |
|---|---|
| `pnpm test` | Vitest unit tests for pure libs and the Agent (`tests/`) |
| `pnpm test:coverage` | the same, with a report in `test-results/coverage` |
| `pnpm typecheck` | `next typegen` + `tsc --noEmit` |
| `pnpm lint` | ESLint |
| `pnpm test:e2e` | Playwright: smoke over public/admin pages (360/390 px included), event registration, `/terms`, cookie note, third-party loads, admin Agent + uploads in token-free test mode (scripted model, in-memory event tools and mailbox, dry-run journal and design writes, intercepted ImageKit), the Studio preview route and the brand page |
| `pnpm test:db` | SQL tests (`supabase/tests/*.sql`) against the live project, always rolled back |
| `pnpm docs:check` | every relative link in the Markdown docs resolves |
| `pnpm test:all` | lint, typecheck, unit and e2e |

CI (`.github/workflows/ci.yml`) runs on every push:
- lint, docs links, typecheck, unit tests and a no-env build;
- e2e only when the Supabase secrets are set;
- DB tests only on manual runs.

## Rules

- New pure logic gets a unit test. New public pages get a line in `e2e/smoke.spec.ts`.
- E2E specs never write to the DB: test mode uses the real service-role client against the live project. They never submit admin forms or send email.
- Test mode (`YRC_E2E` + `YRC_E2E_SECRET`, `src/lib/e2e.ts`) is always off on production and on any Vercel deployment. **Never set it on a deployment.**
