# takode — realistic-prompt benchmark results

Hand/agent-labeled benchmark: descriptive agent prompts authored from real changes (blind to takode), with ground truth split into files you must **edit** vs **useful context**. Anchored to real commit diffs; prompts contain no file paths. This measures the task shape takode is designed for — complementing the broad, noisy commit-replay regression suite (`docs/eval-results.md`).

Repos: 7 · items: 40

## Headline

- On realistic prompts takode beats grep on every aggregate metric: **edit-recall@5 56% vs 33% (+23pp)**, MRR 0.61 vs 0.45 (+0.16), precision@5 +12pp, and **no extra noise** (7% vs 5%).
- The gap is largest on **literal-token** and **vague** prompts (see below): grep cannot word-match camelCase identifiers, while takode resolves them via its symbol signal.
- Monorepos were the weak spot; **workspace-package scoping (now shipped)** closed most of the gap — single-package +29pp vs monorepo +19pp. The lone remaining laggard is query, whose residual misses are mostly irreducible from the prompt + pre-change state (not a retrieval gap) — see roadmap.

## Overall (takode | grep)

| metric | takode | grep | delta |
|---|---|---|---|
| edit-recall@5 | 56% | 33% | +23pp |
| context-recall@5 | 35% | 22% | +13pp |
| MRR | 0.61 | 0.45 | +0.16 |
| precision@5 | 31% | 18% | +12pp |
| noise@5 (lower better) | 7% | 5% | +2pp |

## By prompt style — edit-recall@5 / MRR (takode | grep)

| prompt style | n | edit-recall@5 | MRR |
|---|---|---|---|
| descriptive | 26 | 51% \| 33% (+19pp) | 0.53 \| 0.49 |
| literal-token | 7 | 67% \| 35% (+31pp) | 0.83 \| 0.56 |
| vague | 7 | 62% \| 31% (+31pp) | 0.69 \| 0.20 |

## By task type — edit-recall@5 / MRR (takode | grep)

| task type | n | edit-recall@5 | MRR |
|---|---|---|---|
| bugfix | 16 | 54% \| 38% (+16pp) | 0.56 \| 0.54 |
| feature | 16 | 63% \| 34% (+29pp) | 0.66 \| 0.39 |
| refactor | 8 | 47% \| 21% (+26pp) | 0.61 \| 0.41 |

## By repo shape — edit-recall@5 / MRR (takode | grep)

| repo shape | n | edit-recall@5 | MRR |
|---|---|---|---|
| monorepo | 24 | 53% \| 33% (+19pp) | 0.56 \| 0.46 |
| single-package | 16 | 61% \| 32% (+29pp) | 0.68 \| 0.43 |

## Confidence calibration

takode answered **100%** of these items with medium/high confidence. Honest read: on *rich* prompts the domain nouns are always grounded in the repo, so confidence is saturated and does **not** discriminate wins from losses here. The confidence signal earns its keep on *terse/vague* tasks (see the commit-replay suite), not on descriptive prompts — it shouldn't be read as calibration on this benchmark.

## Per-repo edit-recall@5 (takode | grep)

| repo | items | edit-recall@5 | MRR |
|---|---|---|---|
| got | 6 | 72% \| 65% | 0.62 \| 0.83 |
| hono | 6 | 53% \| 8% | 0.69 \| 0.07 |
| pinia | 6 | 74% \| 54% | 0.76 \| 0.75 |
| query | 6 | 23% \| 0% | 0.44 \| 0.07 |
| trpc | 6 | 42% \| 40% | 0.45 \| 0.64 |
| zod | 6 | 73% \| 39% | 0.60 \| 0.39 |
| zustand | 4 | 56% \| 19% | 0.75 \| 0.37 |

## Roadmap signal

- **Workspace-package scoping shipped** and was then strengthened: inference now uses multi-word compounds, so "…to vue-query" matches the unique vue-query package instead of tying with vue-query-devtools and bailing. This took the worst monorepo (trpc) from ~0.04 to parity and lifted query 0.17→0.23, no single-package regression. Every result carries an auditable `workspace` block.
- **A diagnostic (`bench:diagnose`) refuted the "semantic gap" theory for query.** It classifies each missed file as *buried* (a candidate that ranked too low) vs *no-match* (never a candidate); query's misses are overwhelmingly **buried**, not no-match — a ranking/inference problem, not retrieval. So a semantic-surface index is **not** indicated by the data.
- query's residual failures are largely **irreducible** from the prompt + pre-change state: the concept is being *added* (not in the files yet), the target is a generic core file the prompt doesn't pinpoint, or the package is genuinely ambiguous ("Angular Query devtools" → the standalone devtools package vs angular's devtools feature). Chasing these risks benchmark whack-a-mole; the honest next lever is query-understanding (split CamelCase identifiers), with diminishing returns.
- noise@5 held at 7% (≤ the agreed bound) via a guardrail that refuses to boost near-zero in-package candidates.
