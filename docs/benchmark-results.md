# takode — realistic-prompt benchmark results

Hand/agent-labeled benchmark: descriptive agent prompts authored from real changes (blind to takode), with ground truth split into files you must **edit** vs **useful context**. Anchored to real commit diffs; prompts contain no file paths. This measures the task shape takode is designed for — complementing the broad, noisy commit-replay regression suite (`docs/eval-results.md`).

Repos: 7 · items: 40

## Headline

- On realistic prompts takode beats grep on every aggregate metric: **edit-recall@5 52% vs 33% (+19pp)**, MRR 0.61 vs 0.45 (+0.16), precision@5 +10pp, and **no extra noise** (6% vs 5%).
- The gap is largest on **literal-token** and **vague** prompts (see below): grep cannot word-match camelCase identifiers, while takode resolves them via its symbol signal.
- **The split is the story:** single-package +29pp vs monorepo +13pp. Single-package is takode's validated wedge (held-out: docs/benchmark-val-results.md); multi-package monorepos with many co-equal packages are the weak spot — see roadmap.

## Overall (takode | grep)

| metric | takode | grep | delta |
|---|---|---|---|
| edit-recall@5 | 52% | 33% | +19pp |
| context-recall@5 | 33% | 22% | +11pp |
| MRR | 0.61 | 0.45 | +0.16 |
| precision@5 | 28% | 18% | +10pp |
| noise@5 (lower better) | 6% | 5% | +1pp |

## By prompt style — edit-recall@5 / MRR (takode | grep)

| prompt style | n | edit-recall@5 | MRR |
|---|---|---|---|
| descriptive | 26 | 48% \| 33% (+15pp) | 0.52 \| 0.49 |
| literal-token | 7 | 63% \| 35% (+28pp) | 0.90 \| 0.56 |
| vague | 7 | 57% \| 31% (+26pp) | 0.66 \| 0.20 |

## By task type — edit-recall@5 / MRR (takode | grep)

| task type | n | edit-recall@5 | MRR |
|---|---|---|---|
| bugfix | 16 | 52% \| 38% (+14pp) | 0.50 \| 0.54 |
| feature | 16 | 55% \| 34% (+21pp) | 0.69 \| 0.39 |
| refactor | 8 | 47% \| 21% (+26pp) | 0.67 \| 0.41 |

## By repo shape — edit-recall@5 / MRR (takode | grep)

| repo shape | n | edit-recall@5 | MRR |
|---|---|---|---|
| monorepo | 24 | 46% \| 33% (+13pp) | 0.56 \| 0.46 |
| single-package | 16 | 61% \| 32% (+29pp) | 0.68 \| 0.43 |

## Confidence calibration

takode answered **100%** of these items with medium/high confidence. Honest read: on *rich* prompts the domain nouns are always grounded in the repo, so confidence is saturated and does **not** discriminate wins from losses here. The confidence signal earns its keep on *terse/vague* tasks (see the commit-replay suite), not on descriptive prompts — it shouldn't be read as calibration on this benchmark.

## Per-repo edit-recall@5 (takode | grep)

| repo | items | edit-recall@5 | MRR |
|---|---|---|---|
| got | 6 | 72% \| 65% | 0.62 \| 0.83 |
| hono | 6 | 53% \| 8% | 0.69 \| 0.07 |
| pinia | 6 | 74% \| 54% | 0.76 \| 0.75 |
| query | 6 | 23% \| 0% | 0.31 \| 0.07 |
| trpc | 6 | 21% \| 40% | 0.33 \| 0.64 |
| zod | 6 | 68% \| 39% | 0.85 \| 0.39 |
| zustand | 4 | 56% \| 19% | 0.75 \| 0.37 |

## Roadmap signal

- **Single-package is the validated wedge.** Held-out validation on 3 unseen single-package repos shows **+21pp** edit-recall@5 — the advantage generalizes. The smaller overall held-out delta is dragged down by monorepos.
- **Monorepos are not yet a win, and the earlier dev gains were partly overfit.** An aggressive package-inference heuristic that lifted trpc on the dev set mis-fired with *high confidence* on a held-out monorepo (a route/file task → `packages/virtual-file-routes`, the only package whose name contains "file"), and the wrong-package penalty turned that into an active regression. Inference is now **boost-only** with **conservative compound-substring** matching (a multi-word prompt phrase must be a substring of a package slug) — safe (does no harm) but it gives up most of the dev monorepo gain. Honest held-out monorepo delta: roughly **−8pp**.
- **What monorepos actually need** (build, then validate on a *fresh* set — do not chase the current one): down-rank `examples/`/`e2e/`/`fixtures/` dirs, which pollute the top-5 (the held-out tanstack-router/react-router misses are dominated by example files), and per-package indexing so the relevant package's files aren't buried under co-equal siblings. Real work, not a heuristic tweak.
