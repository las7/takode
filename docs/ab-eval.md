# Live A/B evaluation (Phase B)

This is the experiment that proves the headline claim: **the same agent completes
multi-file tasks with less drag when takode is available.** It is operator-driven —
it needs a real agent CLI (Claude Code, Codex) and credentials, so takode does not
run it for you. takode provides the schema, aggregation, and the metrics table.

## Protocol

1. Pick 10–20 *harder* multi-file TypeScript tasks on 2–3 real repos (e.g. add a
   field through API+type+UI+test; team invite flow; rename a domain type across
   FE/BE; refactor a service signature; a cross-file bug fix).

2. For each task, run the **same agent twice on a clean checkout**:
   - **without**: the agent alone.
   - **with**: the agent with takode installed (`takode init` once, then
     `takode install <agent>`). Encourage the agent to call `prepare_task` before
     editing and `inspect_change` / `validate_change` while working.

3. Record one `RunMetrics` row per (task, arm). Definitions:
   - `success` — ended in a correct, accepted patch.
   - `validationLoops` — number of validate→edit cycles.
   - `failedChecks` — failed typecheck/lint/test runs.
   - `filesRead` — distinct files the agent opened/read.
   - `irrelevantEdits` — files edited that didn't need to change.
   - `missedCallSites` — call sites that should have been updated but weren't.
   - `humanCorrections` — times you had to nudge the agent.
   - `toolCalls` — tool calls until a valid patch.

4. Save the rows into a JSON file matching `src/eval/ab/schema.ts`
   (`{ source, tasks, runs }`). See `src/eval/ab/sample-results.template.json`.

5. Render the comparison table:

   ```bash
   npm run eval:ab path/to/your-results.json
   ```

## Success bar

A compelling result shows directional drag reduction with takode — roughly
20–30% fewer files read, 20–40% fewer validation loops, fewer irrelevant edits /
missed call sites, and a higher task-success rate on the harder tasks. A null
result ("8/10 → 8/10, same loops") means the product isn't compelling yet.

The offline harness (`npm run eval`) is the fast, deterministic companion: it
measures `prepare_task` file precision/recall vs a grep baseline and gates that
takode beats grep on recall.
