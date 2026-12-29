# Testing and CI: what to run, what each suite covers, the rules for test mode

How to run each suite and what each spec covers: [e2e/README.md](../../e2e/README.md). Which test proves which part of the move to Cloudflare: [parity](../parity.md).

## Commands

| Command | What it checks |
|---|---|
| `pnpm test` | Vitest: pure libs and the Agent (`tests/`), everything that touches data on a real local D1 (`tests/db/`), the copy program (`tests/move/`) |
| `pnpm test:coverage` | the same, with a report in `test-results/coverage` |
| `pnpm typecheck` | the Worker's types, `vinext typegen`, `tsc --noEmit` |
| `pnpm lint` | ESLint |
| `pnpm test:e2e` | Playwright on the local Worker with its own fresh database of invented people |
| `pnpm docs:check` | every relative link in the Markdown docs resolves |
| `pnpm test:all` | lint, docs links, typecheck, unit and e2e |

CI (`.github/workflows/ci.yml`) runs lint, docs links, typecheck, unit tests and a build without any env on every push. Browser tests run by hand.

## Rules

- New pure logic gets a unit test. New SQL in `src/db/` and every new migration get one in `tests/db/`. New public pages get a line in `e2e/smoke.spec.ts`.
- No test has a key or reaches a real service: Strava, Resend and the AI are answered inside the tests. Uploads go into a local bucket; the local stand-in for Cloudflare Images ignores quality, blur and the automatic focus and reads no HEIC.
- Test mode (`YRC_E2E` + `YRC_E2E_SECRET`, `src/lib/e2e.ts`) gives the Agent a scripted model and invented mailboxes. A published build can't switch it on: only a build with `LOCAL_APP=1` contains it. **Never set it on a deployment.**
- The test pages `/test` and `/test/outbox` (`worker/test-tools.ts`) exist in every build except `main`'s, and need Cloudflare's login when published.
