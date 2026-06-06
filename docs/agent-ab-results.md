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

## Implication

For a *strong* agent doing *orientation*, takode is a marginal improvement, not a
wedge. takode's value proposition should be re-centered on where it plausibly does
more: (a) the during/after loop (new-errors-only inspection, scoped validation),
(b) the team-authoritative context layer (no grep/LSP equivalent), and (c) weaker
agents / larger or unfamiliar repos — none of which this orientation A/B tests.
Those are the next things to measure before any "agents do better with takode" claim.
