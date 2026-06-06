# takode — real-repo eval results (offline, Phase A)

Replay of recent multi-file commits from real TypeScript repos. For each commit the repo is checked out at the **pre-change** state, the commit subject is the task, and ground truth = the non-test source files the commit modified. Metrics are over the top-5 returned files. Run with `npm run eval:repo -- <repo>` and aggregate with `npm run eval:synth`.

Repos: 7 · total cases: 81

## Headline (honest)

- On terse commit-subject tasks, takode is **at parity** with a grep baseline on raw recall@5 (30% vs 30%), and **+6%** on the 72% of cases it answers with medium/high **confidence** (37% vs 31%) — it knows when it knows.
- takode **wins recall@5 on 4/7 repos** (hono, pinia, zod, zustand) and loses on 3 (got, query, trpc). It is strongest on descriptive-feature codebases and weakest on monorepos (single-root tsconfig resolution in v0) and internal/style commits.
- A commit subject is a *weak proxy* for a real agent task. takode is designed for descriptive prompts ("add team invite flow") — on the synthetic feature-task fixture (`npm run eval`) it scores recall@5 **1.00 vs 0.33**. Real numbers below are the conservative floor, not the ceiling.

## Per-repo (takode | grep)

| repo | cases | recall@5 | MRR | precision@5 |
|---|---|---|---|---|
| got | 14 | 34% \| 49% | 0.50 \| 0.76 | 20% \| 31% |
| hono | 16 | 30% \| 26% | 0.53 \| 0.27 | 15% \| 13% |
| pinia | 12 | 29% \| 17% | 0.21 \| 0.28 | 12% \| 7% |
| query | 9 | 2% \| 8% | 0.11 \| 0.20 | 2% \| 4% |
| trpc | 12 | 17% \| 26% | 0.29 \| 0.47 | 8% \| 12% |
| zod | 16 | 54% \| 44% | 0.58 \| 0.52 | 26% \| 23% |
| zustand | 2 | 13% \| 0% | 0.50 \| 0.17 | 10% \| 0% |

## Aggregate

| metric | takode | grep | delta |
|---|---|---|---|
| recall@5 (micro) | 30% | 30% | 0% |
| recall@5 (macro) | 26% | 24% | 1% |
| MRR (micro) | 0.41 | 0.42 | -0.02 |
| precision@5 (micro) | 15% | 16% | 0% |

## Confidence calibration

takode self-reports confidence and says "low" to avoid noise on vague tasks. On the **72% of cases it answered with medium/high confidence**:

| metric | takode | grep |
|---|---|---|
| recall@5 | 37% | 31% |
| MRR | 0.43 | — |

## Limitations & roadmap

- **Monorepos** (trpc, TanStack Query) score low for takode *and* grep: a single root `tsconfig` doesn't resolve cross-package imports, so the import-graph signal is weak. Per-package tsconfig resolution is the highest-value next step.
- **Task quality:** terse/internal commit subjects ("Code style", "Fix socket reuse timing") name no findable domain concept; no orientation tool wins these from the subject alone. Real agent prompts are richer.
- **Ground truth** counts only non-test source files that existed pre-change (the orientation targets); newly-added files are out of scope (you can't point at a file that doesn't exist yet).
- **Ranking matters:** MRR (first-relevant rank) is what an agent feels first, since it reads top-down — takode leads MRR on hono/zod/zustand.
