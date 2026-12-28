# Docs: how the shelves work

[AGENTS.md](../AGENTS.md) is the entry point and routes here. Two kinds of docs, kept apart:

## `system/`: how YRC works today (reference)

- One page per area. Each fact has one home; other pages link to it instead of repeating it.
- When code changes a fact, update its page in the same commit.
- Area READMEs stay next to their code: [e2e/README.md](../e2e/README.md) (the tests) and [tools/move/README.md](../tools/move/README.md) (the copy program).
- [parity.md](parity.md) is the record of the move to Cloudflare: each old part, what it became, and its test.

## Work items: `backlog/` → `active/` → `done/`

- One topic per file. Many small files, never one big file.
- `backlog/`: not started, including owner to-dos. Named `NN-slug.md` (NN = rough priority). A `# Title` plus 1–4 bullets (what, why, where).
- `active/`: being built right now. A `# Title` plus a short checklist of remaining steps. The folder is absent when nothing is in progress.
- `done/`: shipped, rewritten as a short technical note for future agents: what was built, where it lives, key decisions and gotchas. About 15 lines (reference reports may be longer). Named `YYYY-MM-DD-slug.md`. Link to `system/` pages rather than repeating them.
- Lifecycle: idea → `backlog/`; started → move the same file to `active/`; shipped → move it to `done/`, rewrite it as a tech note, and update the `system/` pages it changed.

## Check

`pnpm docs:check`: every relative link in every Markdown file resolves (CI runs it with lint).
