import type { PackageInfo } from '../../repo/workspace.js';

export interface TargetPackage {
  pkg: PackageInfo;
  /** 0..1 weight applied to boost/penalty. */
  confidence: number;
  label: 'high' | 'medium';
  matched: string[];
}

/**
 * Infer which workspace package a prompt targets. Scores each package by how many
 * prompt tokens match its identifying tokens, IDF-weighted across the package set —
 * so a token in few package names ("angular", "server") is decisive while a
 * ubiquitous one ("query", "client") barely counts. Returns null unless one package
 * stands out (we boost, never hard-filter, so a miss is harmless).
 */
export function inferTargetPackage(
  packages: PackageInfo[],
  promptTokens: Iterable<string>,
): TargetPackage | null {
  if (packages.length < 2) return null;

  const df = new Map<string, number>();
  for (const p of packages) for (const t of new Set(p.tokens)) df.set(t, (df.get(t) ?? 0) + 1);
  const P = packages.length;
  const idf = (t: string): number => Math.log((P + 1) / ((df.get(t) ?? 0) + 1));

  const prompt = new Set([...promptTokens].map((t) => t.toLowerCase()));
  const scored = packages
    .map((p) => {
      let s = 0;
      const matched: string[] = [];
      for (const t of new Set(p.tokens)) {
        if (prompt.has(t)) {
          s += idf(t);
          matched.push(t);
        }
      }
      return { p, s, matched };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);

  const top = scored[0];
  if (!top || top.s < 0.5) return null; // nothing distinctive matched
  const margin = top.s - (scored[1]?.s ?? 0);

  let confidence = 0;
  if (margin >= 0.6 && top.s >= 0.9) confidence = 1.0;
  else if (margin >= 0.2) confidence = 0.6;
  if (confidence === 0) return null; // ambiguous between packages → don't scope

  return { pkg: top.p, confidence, label: confidence >= 1 ? 'high' : 'medium', matched: top.matched };
}
