# takode — real agent A/B (orientation)

The honest, end-to-end test of the thesis, under the right framing: **grep is the
floor the agent already has.** Two agents get the same task on the same repo at its
pre-change state — one may explore only with shell/grep, the other only with
takode's tools (`prepare_task`, `search`, `impact_of`). Each reports the files it
would edit and its effort. Neither may look at git history.

10 real multi-file tasks across 5 single-package repos (got, hono, zustand, h3, ky).
Subagents act as the agents-under-test.

## Result

| metric | agent + grep | agent + takode | Δ |
|---|---|---|---|
| recall (ground-truth files) | 0.88 | 0.84 | −0.03 (tie) |
| precision (clean file set) | 0.88 | 0.95 | +0.07 |
| files opened | 5.6 | 4.8 | −0.8 |
| tool calls | 6.8 | 8.1 | +1.3 |

## Honest read

- **Recall is tied.** A capable agent greps effectively, so grep-only is a strong
  baseline on these tasks. takode does **not** find materially more of the right
  files for such an agent.
- **takode's real edge is modest:** a cleaner result set (+7pp precision — fewer
  wrong files) and ~14% fewer files opened (it hands back annotated answers instead
  of forcing read-and-filter), at the cost of a few more tool calls.
- **The ranking benchmark (+22pp edit-recall@5) overstated the real-agent benefit.**
  That measured takode-ranking vs grep-ranking; this measures agent-vs-agent, where
  the agent *wields* grep skillfully and closes most of the gap.

## Caveats (so the number isn't over-read)

- n=10; subagents as the agent (not Claude Code / Codex driven externally); single
  grader; `filesOpened` is self-reported. Indicative, not definitive.
- **Orientation only.** This measures finding-the-right-files. It does NOT measure
  the during/after moments (`inspect_change` catching new errors, `validate_change`
  scoping tests) or the standardized team-context layer — where takode's value may
  concentrate.
- takode tools were invoked as one-shot subprocesses (each counts as a tool call);
  a persistent MCP integration wouldn't change the count but would be faster.

## Implication (orientation)

For a *strong* agent doing *orientation*, takode is a marginal improvement, not a
wedge. The next thing to test was the during/after loop.

---

# During/after A/B

The scenario where takode's tools *should* win: after a **breaking** multi-file
change, `impact_of` lists every call site up front (edit once) and `inspect_change`
shows only the errors you introduced — vs a baseline agent running `tsc` and grep
itself. Two breaking changes on ky (add a required arg to `HTTPError`; rename
`TimeoutError`), each done by both arms to a clean typecheck. n=2 — a probe.

| scenario | validation loops (baseline → takode) | both complete & clean |
|---|---|---|
| HTTPError required arg | 2 → 2 | yes (same files) |
| TimeoutError rename | 4 → **6** | yes (same files) |

**takode did not reduce the loop** (tie, then worse), and both arms ended clean
having edited the same files. A capable agent + `tsc` is a complete, well-used
oracle for breaking changes.

Worse, takode's semantic tools **misled** — and this exposed two real bugs:

1. **`inspect_change` baseline-scope false positives.** ky's tsconfig includes only
   `source/`, so the diagnostics baseline is source-scoped. When edits pulled *test*
   files into the inspection scope, their **pre-existing** errors surfaced as "new"
   (9 in one scenario, **314** in the other). The agent had to do a manual
   before/after to confirm the real net-new count was **0**. *Fix: only report
   diagnostics for files covered by the baseline scope, or recompute the baseline
   over the expanded scope — never flag pre-existing errors in newly-pulled-in files.*
2. **`impact_of` misses call sites outside the TS program.** It traces references
   within the tsconfig's files; ky's tests are excluded, so the test call sites were
   missed and the agent fell back to **grep**. *Fix: fall back to lexical search for
   references in files outside the program, or clearly flag incompleteness.*

## Implication (overall)

Across **both** agent A/Bs — orientation and during/after — takode's
code-intelligence tools are **neutral-to-worse** for a capable agent wielding
grep + `tsc`, and their semantic outputs have scope bugs that mislead. The honest
conclusion: *"better code intelligence for strong agents" is not the wedge.*

Where value might still be (still untested): the **team-authoritative context
layer** (standardized commands / important files / test↔area maps — team *intent*,
which no grep/LSP/`tsc` provides and no recall metric captures), and **weaker agents
/ larger-unfamiliar repos** where grep+tsc actually flail. Those — not code
intelligence — are where to look next, if anywhere.

---

# Weak-agent A/B (cost asymmetry)

Re-ran the orientation A/B with **haiku** agents (vs the opus run above) to test
"do cheap agents punch up with takode?".

| metric | grep | takode | Δ |
|---|---|---|---|
| recall | 0.90 | 0.90 | 0.00 |
| precision | 0.82 | 0.86 | +0.04 |
| files opened | 6.7 | 7.2 | +0.5 |
| **tool calls** | **17.1** | **11.4** | **−5.7 (−33%)** |

**Correctness lift: none.** A cheap agent already reaches 0.90 recall with grep on
these (single-package, fairly clear) tasks — takode does not make it find more of
the right files. So "cheap agents become as correct as expensive ones" is **not**
supported here.

**Efficiency lift: real, and it scales with agent weakness.** The weak agent
*flails* with grep (17 tool calls); takode condenses that to 11 (−33%). The strong
agent was already efficient (6.8), so takode slightly *added* calls (8.1). takode's
effort-reduction shows up exactly where the agent is inefficient — cheap models.

Honest reframe of the cost-asymmetry pitch: not "cheap models punch up" (capability)
but "cheap models flail less" (fewer round-trips → cheaper/faster at scale). Real,
but narrower — and these tasks may be too easy to expose a correctness gap; harder
settings (large monorepos, ambiguous tasks) remain untested.

## Net across the orientation runs (interim)
takode is **not a correctness multiplier** for capable agents. Its measured wins are
efficiency for cheap agents and `recall`. See the cross-cut below.

---

# Harder-setting A/B (monorepo + weak agent)

Re-ran orientation on **monorepo** tasks (trpc, query, react-router, tanstack-router,
vue-core) with **haiku** agents — where grep should finally break down.

| metric | grep | takode | Δ |
|---|---|---|---|
| recall | 0.75 | 0.72 | −0.03 |
| precision | 0.85 | 0.96 | +0.11 |
| files opened | 6.8 | 5.9 | −0.9 |
| **tool calls** | **20.7** | **9.6** | **−11.1 (−54%)** |

Even here, **no correctness lift** (recall tied; both lower than single-package,
confirming the tasks are harder). But the **efficiency win is huge**: a weak agent on
a big monorepo *flails* with grep (20.7 calls) and takode more than halves it (9.6).
Precision gap widens too (grep is noisier on big repos).

## The cross-cut (all four orientation A/Bs)

| condition | recall (grep→takode) | tool calls (grep→takode) |
|---|---|---|
| strong agent · single-pkg | 0.88 → 0.84 | 6.8 → 8.1 (**+19%**) |
| weak agent · single-pkg | 0.90 → 0.90 | 17.1 → 11.4 (**−33%**) |
| weak agent · monorepo | 0.75 → 0.72 | 20.7 → 9.6 (**−54%**) |

Two laws:
1. **Recall is always tied.** takode never improves *correctness* — any agent tier,
   any repo shape. Settled across four conditions.
2. **The efficiency win scales with difficulty.** Strong+easy: takode slightly *adds*
   calls. Weak+easy: −33%. Weak+hard: −54%. takode's value is **drag reduction**, and
   it grows precisely where drag is worst — cheap models on large/unfamiliar repos.

## Final verdict
takode is an **efficiency multiplier, not a correctness multiplier.** It doesn't make
agents find better answers; it makes them reach the same answer with far fewer
round-trips — most when the agent is cheap and the repo is large. That *is* the
original "agent drag" thesis, quantified. Survivors of every eval: **(1) efficiency at
scale** (−33%→−54% tool calls), **(2) the team layer** (committed non-derivable
intent, 0/6→6/6 — see team-layer-results.md), **(3) `recall`** (institutional memory;
outcome-eval pending). NOT a way to make a smart agent smarter.
