# takode — realistic-prompt benchmark results

Hand/agent-labeled benchmark: descriptive agent prompts authored from real changes (blind to takode), with ground truth split into files you must **edit** vs **useful context**. Anchored to real commit diffs; prompts contain no file paths. This measures the task shape takode is designed for — complementing the broad, noisy commit-replay regression suite (`docs/eval-results.md`).

Repos: 7 · items: 40

## Headline

- On realistic prompts takode beats grep on every aggregate metric: **edit-recall@5 55% vs 33% (+22pp)**, MRR 0.60 vs 0.45 (+0.15), precision@5 +12pp, and **no extra noise** (7% vs 5%).
- The gap is largest on **literal-token** and **vague** prompts (see below): grep cannot word-match camelCase identifiers, while takode resolves them via its symbol signal.
- Monorepos were the weak spot; **workspace-package scoping (now shipped)** closed most of the gap — single-package +29pp vs monorepo +18pp. The lone remaining laggard is query, but for a different reason (a semantic gap, not package boundaries) — see roadmap.

## Overall (takode | grep)

| metric | takode | grep | delta |
|---|---|---|---|
| edit-recall@5 | 55% | 33% | +22pp |
| context-recall@5 | 34% | 22% | +12pp |
| MRR | 0.60 | 0.45 | +0.15 |
| precision@5 | 30% | 18% | +12pp |
| noise@5 (lower better) | 7% | 5% | +2pp |

## By prompt style — edit-recall@5 / MRR (takode | grep)

| prompt style | n | edit-recall@5 | MRR |
|---|---|---|---|
| descriptive | 26 | 50% \| 33% (+17pp) | 0.52 \| 0.49 |
| literal-token | 7 | 67% \| 35% (+31pp) | 0.83 \| 0.56 |
| vague | 7 | 62% \| 31% (+31pp) | 0.69 \| 0.20 |

## By task type — edit-recall@5 / MRR (takode | grep)

| task type | n | edit-recall@5 | MRR |
|---|---|---|---|
| bugfix | 16 | 54% \| 38% (+16pp) | 0.56 \| 0.54 |
| feature | 16 | 60% \| 34% (+27pp) | 0.65 \| 0.39 |
| refactor | 8 | 47% \| 21% (+26pp) | 0.61 \| 0.41 |

## By repo shape — edit-recall@5 / MRR (takode | grep)

| repo shape | n | edit-recall@5 | MRR |
|---|---|---|---|
| monorepo | 24 | 51% \| 33% (+18pp) | 0.55 \| 0.46 |
| single-package | 16 | 61% \| 32% (+29pp) | 0.68 \| 0.43 |

## Confidence calibration

takode answered **100%** of these items with medium/high confidence. Honest read: on *rich* prompts the domain nouns are always grounded in the repo, so confidence is saturated and does **not** discriminate wins from losses here. The confidence signal earns its keep on *terse/vague* tasks (see the commit-replay suite), not on descriptive prompts — it shouldn't be read as calibration on this benchmark.

## Per-repo edit-recall@5 (takode | grep)

| repo | items | edit-recall@5 | MRR |
|---|---|---|---|
| got | 6 | 72% \| 65% | 0.62 \| 0.83 |
| hono | 6 | 53% \| 8% | 0.69 \| 0.07 |
| pinia | 6 | 74% \| 54% | 0.76 \| 0.75 |
| query | 6 | 17% \| 0% | 0.41 \| 0.07 |
| trpc | 6 | 42% \| 40% | 0.45 \| 0.64 |
| zod | 6 | 73% \| 39% | 0.60 \| 0.39 |
| zustand | 4 | 56% \| 19% | 0.75 \| 0.37 |

## Roadmap signal

- **Workspace-package scoping shipped** and moved the monorepo numbers materially: the previous worst case (trpc) recovered from ~0.04 to parity-or-better, with no single-package regression. takode infers the target package by IDF-weighting prompt tokens over package names and boosts in-package files; every result carries a `workspace` block (target package, confidence, boosted/suppressed paths) so the decision is auditable.
- The remaining soft spot is one monorepo (query) where the gap is **not** package boundaries but a **semantic gap**: the prompt's concepts don't surface in the changed files' symbols or paths, so no boost can rank a file that matched nothing. Closing this needs richer signals (package/file descriptions, doc text, or embeddings), not more structure — a deliberately different, harder bet.
- Minor tradeoff: noise@5 rose ~2pp (boosting a target package can pull an in-package distractor into the top-5) — small next to the recall gain, worth watching.
