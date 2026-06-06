# takode — team-authoritative layer eval

Tests the moat hypothesis: committed team *intent* (authoritative commands, etc.)
makes agents behave consistently/correctly on choices that are **not derivable** from
the code. Fixture: a repo whose package.json has both an obvious script (`test`,
`typecheck`) and the team's real one (`test:ci`, `check`); a `takode.config.json`
pins the authoritative ones. 6 haiku agents per arm answer "which command does this
team want me to run?".

## v1 — does the `repo_context` *tool* beat agents reading the repo?

| arm | answer | authoritative |
|---|---|---|
| without repo_context (shell only) | `npm run test:ci` / `npm run check` (6/6) | 6/6 |
| with repo_context | `npm run test:ci` / `npm run check` (6/6) | 6/6 |

**Null result.** The "without" agents simply `cat`'d `takode.config.json` and honored
it. The *tool* adds nothing over the *committed file*. → takode's value here is the
config convention, not an MCP tool to read it.

## v2 — does committing intent at all change behavior? (config vs no-config, both shell-only)

| arm | test command | authoritative |
|---|---|---|
| **no config** (must guess) | `npm test` / `vitest` / `npm run typecheck` (6/6) | **0/6** |
| **config committed** | `npm run test:ci` / `npm run check` (6/6) | **6/6** |

**Clean positive.** Without committed intent, every agent picks the obvious default —
and *cannot* know `test:ci` is authoritative, because it isn't derivable. With it
committed: **0/6 → 6/6** onto the team's actual command, with full agreement.

## Verdict

The team layer is the first thing in the eval suite that clearly beats baseline — and
it does so exactly where the thesis said it would: **non-derivable team intent.** But:

- The win is delivered by the **committed config file** (agents read it), *not* by a
  special tool (v1 null). takode's real contributions are (a) defining/standardizing
  the convention to commit, and (b) **feeding that config into the deterministic tools**
  — `validate_change` recommends `test:ci` not `test`; the ranker uses `importantFiles`
  / `weights`; etc.
- Value exists only where the team's choice is non-obvious (special CI flags,
  monorepo-specific commands, where-things-go). For derivable/obvious things: none.

Implication: the moat is "standardized, committed, machine-usable team context that
powers deterministic tooling" — closer to an AGENTS.md-that-drives-validation than a
code-intelligence tool. Worth pursuing; modest and convention-driven, not magic.
