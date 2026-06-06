# takode

**An open-source MCP runtime that helps AI coding agents make correct multi-file
changes in real repos with fewer failed loops.**

Strong agents (Claude Code, Codex, Cursor, Cline) are already good at small fixes.
The drag shows up on **larger, unfamiliar, multi-file** work: reading too many
files, picking the wrong pattern, missing related tests and call sites, running the
wrong validation. takode is a standardized **repo-orientation + validation layer**
that attacks exactly that — the same agent, oriented faster.

It exposes three high-leverage MCP tools around the three moments of a change:

| Tool | When | Answers |
|---|---|---|
| `prepare_task(task)` | before editing | which files, symbols, tests, and conventions matter — explained, not a grep dump |
| `inspect_change()` | during / after editing | what changed, the blast radius, and the **new** TypeScript errors vs a baseline |
| `validate_change()` | before finishing | the **scoped** commands to run (typecheck / tests / lint), with reasons |

v0 goes **deep on TypeScript** (in-process compiler API) and is **polyglot by
design**: a tree-sitter structural spine means `prepare_task` already works on other
languages (Python/Go/Rust grammars included); deep type diagnostics are TS-only for
now and other languages drop in behind one `LanguageProvider` interface.

## Quickstart

```bash
npm install         # then `npm run build`
takode init         # index the repo, capture a diagnostics baseline, scaffold config
takode install claude   # merge the takode server into .mcp.json (project scope)
```

Then open your agent — it can call `prepare_task` / `inspect_change` /
`validate_change`. For local development against this build, use
`takode install claude --local`.

## How it works

```
agent ──MCP(stdio)──► takode runtime ──► RepoIndex (files/imports/exports/symbols/tests/scripts)
                                     ├──► LanguageProvider: TypeScript compiler API (deep) | tree-sitter (other langs)
                                     ├──► git working-tree diff → affected symbols + blast radius
                                     └──► diagnostics baseline (.takode/baseline.json) → new-errors-only
```

- **Zero-config** by default; an optional committed `takode.config.json` lets a team
  pin authoritative commands, important files, and test↔area maps.
- **stdout is sacred**: it's the JSON-RPC channel, so all logging goes to stderr.

## Evaluation

takode is built to be measured — honestly, including where it falls short. Three
lenses, strongest first:

- **Realistic-prompt benchmark** (`npm run bench:run` / `bench:synth`) — the headline.
  40 descriptive agent prompts authored from real changes **blind to takode** (no file
  paths leaked), across 7 repos, with ground truth split into **must-edit** vs **useful
  context**. takode beats a grep baseline on every metric: **edit-recall@5 56% vs 33%
  (+23pp)**, **MRR 0.61 vs 0.45**, precision +12pp. The gap widens on literal-token
  (+31pp) and vague (+31pp) prompts (grep can't word-match camelCase identifiers).
  **Workspace-package scoping** makes ranking monorepo-aware (infer the target package
  from the prompt, boost in-package files) — it took the worst monorepo case from 0.04
  to parity with no single-package regression. Full breakdown:
  **[docs/benchmark-results.md](docs/benchmark-results.md)**.
- **Commit-replay regression suite** (`npm run eval:repo` / `eval:synth`) — broad,
  noisy, cheap, anti-overfit. Replays 81 real commits at pre-change state; terse commit
  subjects are weak task proxies, so takode is ~at parity here (+6pp on confident cases).
  Kept as a regression guard, not the product claim: **[docs/eval-results.md](docs/eval-results.md)**.
- **Synthetic gate** (`npm run eval`): a fast deterministic CI check — recall@5 **1.00
  vs grep 0.33**. **Live A/B** (operator-driven, `npm run eval:ab`): the same agent with
  vs without takode on real tasks — [docs/ab-eval.md](docs/ab-eval.md).

## Status

POC. TypeScript-first, single-repo, local. Not yet published to npm.

## License

Apache-2.0
