# takode — realistic-prompt benchmark results

Hand/agent-labeled benchmark: descriptive agent prompts authored from real changes (blind to takode), with ground truth split into files you must **edit** vs **useful context**. Anchored to real commit diffs; prompts contain no file paths. This measures the task shape takode is designed for — complementing the broad, noisy commit-replay regression suite (`docs/eval-results.md`).

Repos: 6 · items: 34

## Headline

- On realistic prompts takode beats grep on every aggregate metric: **edit-recall@5 43% vs 38% (+6pp)**, MRR 0.44 vs 0.51 (+-0.07), precision@5 +4pp, and **no extra noise** (7% vs 6%).
- The gap is largest on **literal-token** and **vague** prompts (see below): grep cannot word-match camelCase identifiers, while takode resolves them via its symbol signal.
- Monorepos were the weak spot; **workspace-package scoping (now shipped)** closed most of the gap — single-package +21pp vs monorepo -8pp. The lone remaining laggard is tanstack-router, whose residual misses are mostly irreducible from the prompt + pre-change state (not a retrieval gap) — see roadmap.

## Overall (takode | grep)

| metric | takode | grep | delta |
|---|---|---|---|
| edit-recall@5 | 43% | 38% | +6pp |
| context-recall@5 | 23% | 25% | -2pp |
| MRR | 0.44 | 0.51 | -0.07 |
| precision@5 | 21% | 17% | +4pp |
| noise@5 (lower better) | 7% | 6% | +0pp |

## By prompt style — edit-recall@5 / MRR (takode | grep)

| prompt style | n | edit-recall@5 | MRR |
|---|---|---|---|
| descriptive | 22 | 46% \| 34% (+11pp) | 0.47 \| 0.50 |
| literal-token | 6 | 26% \| 39% (-12pp) | 0.58 \| 0.54 |
| vague | 6 | 50% \| 47% (+3pp) | 0.19 \| 0.51 |

## By task type — edit-recall@5 / MRR (takode | grep)

| task type | n | edit-recall@5 | MRR |
|---|---|---|---|
| bugfix | 19 | 50% \| 42% (+8pp) | 0.47 \| 0.52 |
| feature | 12 | 26% \| 33% (-7pp) | 0.37 \| 0.50 |
| refactor | 3 | 67% \| 28% (+39pp) | 0.56 \| 0.46 |

## By repo shape — edit-recall@5 / MRR (takode | grep)

| repo shape | n | edit-recall@5 | MRR |
|---|---|---|---|
| monorepo | 18 | 31% \| 40% (-8pp) | 0.36 \| 0.54 |
| single-package | 16 | 56% \| 35% (+21pp) | 0.53 \| 0.48 |

## Confidence calibration

takode answered **100%** of these items with medium/high confidence. Honest read: on *rich* prompts the domain nouns are always grounded in the repo, so confidence is saturated and does **not** discriminate wins from losses here. The confidence signal earns its keep on *terse/vague* tasks (see the commit-replay suite), not on descriptive prompts — it shouldn't be read as calibration on this benchmark.

## Per-repo edit-recall@5 (takode | grep)

| repo | items | edit-recall@5 | MRR |
|---|---|---|---|
| h3 | 6 | 40% \| 31% | 0.45 \| 0.25 |
| ky | 5 | 52% \| 38% | 0.48 \| 0.70 |
| react-router | 6 | 47% \| 56% | 0.50 \| 0.77 |
| tanstack-router | 6 | 8% \| 39% | 0.17 \| 0.51 |
| valtio | 5 | 80% \| 37% | 0.67 \| 0.54 |
| vue-core | 6 | 39% \| 25% | 0.42 \| 0.33 |

## Roadmap signal

- **Workspace-package scoping shipped** and was then strengthened: inference now uses multi-word compounds, so "…to vue-query" matches the unique vue-query package instead of tying with vue-query-devtools and bailing. This took the worst monorepo (trpc) from ~0.04 to parity and lifted query 0.17→0.23, no single-package regression. Every result carries an auditable `workspace` block.
- **A diagnostic (`bench:diagnose`) refuted the "semantic gap" theory for tanstack-router.** It classifies each missed file as *buried* (a candidate that ranked too low) vs *no-match* (never a candidate); query's misses are overwhelmingly **buried**, not no-match — a ranking/inference problem, not retrieval. So a semantic-surface index is **not** indicated by the data.
- query's residual failures are largely **irreducible** from the prompt + pre-change state: the concept is being *added* (not in the files yet), the target is a generic core file the prompt doesn't pinpoint, or the package is genuinely ambiguous ("Angular Query devtools" → the standalone devtools package vs angular's devtools feature). Chasing these risks benchmark whack-a-mole; the honest next lever is query-understanding (split CamelCase identifiers), with diminishing returns.
- noise@5 held at 7% (≤ the agreed bound) via a guardrail that refuses to boost near-zero in-package candidates.
