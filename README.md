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
| `search(query)` | anytime | grep, **subsumed** — every hit annotated with its enclosing symbol, file role (test/source), and package |
| `impact_of(file\|symbol)` | before changing a signature | the **precise** call sites (real references, not text) + the tests guarding them |
| `inspect_change()` | during / after editing | what changed, the blast radius, and the **new** TypeScript errors vs a baseline |
| `validate_change()` | before finishing | the **scoped** commands to run (typecheck / tests / lint), with reasons |

takode **includes** grep rather than competing with it: `search` is the lexical floor every agent already has, enriched with structure grep can't see. The other tools go beyond it.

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

- **Realistic-prompt benchmark + held-out validation** — the honest headline.
  Descriptive agent prompts authored from real changes **blind to takode** (no file
  paths leaked), ground truth split into **must-edit** vs **useful context**. The
  decisive result is **held-out validation** on 6 *unseen* repos: on **single-package**
  repos takode beats grep by **+23pp edit-recall@5** — the advantage **generalizes**.
  On **multi-package monorepos** it's roughly at parity (≈ −4pp held-out): the dev-set
  monorepo gains were partly overfit, and validation caught it. Overall held-out
  **+9pp**; dev **+22pp**. Every ranking lever is **ablation-justified** — each one's
  contribution is measured, and a net-negative `exactBonus` was cut and the cut
  re-validated on held-out (it improved both dev and unseen repos). The validated
  claim is single-package; broad-monorepo support is explicit future work. Full story
  incl. the overfitting + ablation: **[docs/benchmark-results.md](docs/benchmark-results.md)** +
  **[docs/benchmark-val-results.md](docs/benchmark-val-results.md)**.
- **Commit-replay regression suite** (`npm run eval:repo` / `eval:synth`) — broad,
  noisy, cheap, anti-overfit. Replays 81 real commits at pre-change state; terse commit
  subjects are weak task proxies, so takode is ~at parity here (+6pp on confident cases).
  Kept as a regression guard, not the product claim: **[docs/eval-results.md](docs/eval-results.md)**.
- **Real agent A/B** (the honest, end-to-end test): an agent doing real tasks with
  takode vs with **just grep** (both have shell). On 10 tasks, orientation **recall is
  tied** (0.84 vs 0.88) — a capable agent greps well, so grep is a strong floor. takode's
  measured edge is modest: cleaner sets (+7pp precision) and ~14% fewer files opened. The
  ranking benchmark above (+22pp) measured *ranking vs ranking*; agent-vs-agent closes
  most of that. takode's value likely concentrates in the during/after loop, the team
  layer, and weaker agents / larger repos — not orientation for strong agents. Full read +
  caveats: **[docs/agent-ab-results.md](docs/agent-ab-results.md)**.
- **Synthetic gate** (`npm run eval`): a fast deterministic CI check — recall@5 1.00 vs
  grep 0.33. **Operator A/B template** (`npm run eval:ab`): [docs/ab-eval.md](docs/ab-eval.md).

## Status

POC. TypeScript-first, single-repo, local. Not yet published to npm.

## License

Apache-2.0
