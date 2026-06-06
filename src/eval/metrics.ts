/** Ranking-quality metrics for prepare_task vs. ground-truth changed files. */

export function precisionAtK(ranked: string[], gt: Set<string>, k: number): number {
  const top = ranked.slice(0, k);
  if (top.length === 0) return 0;
  const hit = top.filter((p) => gt.has(p)).length;
  return hit / k;
}

export function recallAtK(ranked: string[], gt: Set<string>, k: number): number {
  if (gt.size === 0) return 0;
  const top = new Set(ranked.slice(0, k));
  let hit = 0;
  for (const g of gt) if (top.has(g)) hit++;
  return hit / gt.size;
}

/** Reciprocal rank of the first ground-truth file (0 if none returned). */
export function reciprocalRank(ranked: string[], gt: Set<string>): number {
  for (let i = 0; i < ranked.length; i++) {
    const p = ranked[i];
    if (p !== undefined && gt.has(p)) return 1 / (i + 1);
  }
  return 0;
}

export function mean(xs: number[]): number {
  return xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;
}
