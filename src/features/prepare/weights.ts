/**
 * All ranking parameters in one place — data, not scattered code literals. This is
 * what makes tuning a *measured* change (ablate each lever, fit the survivors,
 * validate on held-out) instead of hand-nudged magic numbers. Every field here is a
 * lever the ablation harness (src/eval/bench/ablate.ts) can neutralize to measure
 * its marginal contribution.
 */
export interface RankConfig {
  // signal weights (linear combination)
  wSym: number;
  wPath: number;
  wLex: number;
  wImportExp: number;
  wAgreement: number;
  agreementCap: number;
  // bonuses / boosts
  exactBonus: number;
  pkgBoost: number;
  minBoostBase: number;
  // penalties (set coefficient to 0 to disable)
  hubThreshold: number;
  hubPenalty: number;
  barrelPenalty: number;
  lexCapEnabled: boolean;
  // selection
  strong: number;
  floor: number;
  gapCut: number;
  maxFiles: number;
  maxSymbols: number;
}

export const DEFAULT_RANK_CONFIG: RankConfig = {
  wSym: 0.42,
  wPath: 0.2,
  wLex: 0.16,
  wImportExp: 0.1,
  wAgreement: 0.1,
  agreementCap: 2,
  // ablation across the dev benchmark showed exactBonus is net-NEGATIVE (−3pp
  // edit-recall@5): an exact name-match in the wrong file out-boosts the right
  // files. Cut to 0 (kept as a lever in case weight-fitting later revalues it).
  exactBonus: 0,
  pkgBoost: 0.2,
  minBoostBase: 0.05,
  hubThreshold: 25,
  hubPenalty: 0.3,
  barrelPenalty: 0.4,
  lexCapEnabled: true,
  strong: 0.45,
  floor: 0.2,
  gapCut: 0.6,
  maxFiles: 8,
  maxSymbols: 10,
};
