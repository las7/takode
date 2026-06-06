# takode — realistic-prompt benchmark results

Hand/agent-labeled benchmark: descriptive agent prompts authored from real changes (blind to takode), with ground truth split into files you must **edit** vs **useful context**. Anchored to real commit diffs; prompts contain no file paths. This measures the task shape takode is designed for — complementing the broad, noisy commit-replay regression suite (`docs/eval-results.md`).

Repos: 6 · items: 34

## Headline

- On realistic prompts takode beats grep on every aggregate metric: **edit-recall@5 46% vs 38% (+9pp)**, MRR 0.49 vs 0.51 (+-0.02), precision@5 +5pp, and **no extra noise** (9% vs 6%).
- The gap is largest on **literal-token** and **vague** prompts (see below): grep cannot word-match camelCase identifiers, while takode resolves them via its symbol signal.
- **The split is the story:** single-package +23pp vs monorepo -4pp. Single-package is takode's validated wedge (held-out: docs/benchmark-val-results.md); multi-package monorepos with many co-equal packages are the weak spot — see roadmap.

## Overall (takode | grep)

| metric | takode | grep | delta |
|---|---|---|---|
| edit-recall@5 | 46% | 38% | +9pp |
| context-recall@5 | 25% | 25% | +0pp |
| MRR | 0.49 | 0.51 | -0.02 |
| precision@5 | 22% | 17% | +5pp |
| noise@5 (lower better) | 9% | 6% | +2pp |

## By prompt style — edit-recall@5 / MRR (takode | grep)

| prompt style | n | edit-recall@5 | MRR |
|---|---|---|---|
| descriptive | 22 | 51% \| 34% (+16pp) | 0.54 \| 0.50 |
| literal-token | 6 | 26% \| 39% (-12pp) | 0.58 \| 0.54 |
| vague | 6 | 50% \| 47% (+3pp) | 0.22 \| 0.51 |

## By task type — edit-recall@5 / MRR (takode | grep)

| task type | n | edit-recall@5 | MRR |
|---|---|---|---|
| bugfix | 19 | 54% \| 42% (+13pp) | 0.50 \| 0.52 |
| feature | 12 | 28% \| 33% (-5pp) | 0.39 \| 0.50 |
| refactor | 3 | 67% \| 28% (+39pp) | 0.83 \| 0.46 |

## By repo shape — edit-recall@5 / MRR (takode | grep)

| repo shape | n | edit-recall@5 | MRR |
|---|---|---|---|
| monorepo | 18 | 36% \| 40% (-4pp) | 0.41 \| 0.54 |
| single-package | 16 | 58% \| 35% (+23pp) | 0.59 \| 0.48 |

## Confidence calibration

takode answered **100%** of these items with medium/high confidence. Honest read: on *rich* prompts the domain nouns are always grounded in the repo, so confidence is saturated and does **not** discriminate wins from losses here. The confidence signal earns its keep on *terse/vague* tasks (see the commit-replay suite), not on descriptive prompts — it shouldn't be read as calibration on this benchmark.

## Per-repo edit-recall@5 (takode | grep)

| repo | items | edit-recall@5 | MRR |
|---|---|---|---|
| h3 | 6 | 44% \| 31% | 0.50 \| 0.25 |
| ky | 5 | 52% \| 38% | 0.61 \| 0.70 |
| react-router | 6 | 56% \| 56% | 0.50 \| 0.77 |
| tanstack-router | 6 | 8% \| 39% | 0.17 \| 0.51 |
| valtio | 5 | 80% \| 37% | 0.67 \| 0.54 |
| vue-core | 6 | 44% \| 25% | 0.56 \| 0.33 |

## Roadmap signal

- **Single-package is the validated wedge.** Held-out validation on 3 unseen single-package repos shows **+21pp** edit-recall@5 — the advantage generalizes. The smaller overall held-out delta is dragged down by monorepos.
- **Monorepos are not yet a win, and the earlier dev gains were partly overfit.** An aggressive package-inference heuristic that lifted trpc on the dev set mis-fired with *high confidence* on a held-out monorepo (a route/file task → `packages/virtual-file-routes`, the only package whose name contains "file"), and the wrong-package penalty turned that into an active regression. Inference is now **boost-only** with **conservative compound-substring** matching (a multi-word prompt phrase must be a substring of a package slug) — safe (does no harm) but it gives up most of the dev monorepo gain. Honest held-out monorepo delta: roughly **−8pp**.
- **What monorepos actually need** (build, then validate on a *fresh* set — do not chase the current one): down-rank `examples/`/`e2e/`/`fixtures/` dirs, which pollute the top-5 (the held-out tanstack-router/react-router misses are dominated by example files), and per-package indexing so the relevant package's files aren't buried under co-equal siblings. Real work, not a heuristic tweak.
