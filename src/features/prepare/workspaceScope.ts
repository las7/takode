import type { PackageInfo } from '../../repo/workspace.js';

export interface TargetPackage {
  pkg: PackageInfo;
  /** 0..1 weight applied to the boost. */
  confidence: number;
  label: 'high' | 'medium';
  matched: string[];
}

/** A package's identifying slugs: its directory basename and its name without scope. */
function slugsOf(p: PackageInfo): string[] {
  return [p.dir.split('/').pop() ?? '', p.name.replace(/^@[^/]+\//, '')].filter((s) => s.length >= 4);
}

/**
 * Infer which workspace package a prompt targets — conservatively, by COMPOUND
 * SUBSTRING match. A multi-word phrase from the prompt ("vue query", "tanstack
 * react query") must be a substring of a package slug ("vue-query",
 * "tanstack-react-query"); the longest such match wins. Single common words
 * ("file", "route") are deliberately NOT used as selectors — on held-out monorepos
 * they caused confident mis-inference (a route/file task → packages/virtual-file-
 * routes). Returns null unless one package clearly stands out; the caller only
 * BOOSTS (never penalizes), so a miss is harmless.
 */
export function inferTargetPackage(
  packages: PackageInfo[],
  promptWords: string[],
): TargetPackage | null {
  if (packages.length < 2) return null;
  const words = promptWords.filter((w) => w.length >= 2);
  const compounds: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (i + 1 < words.length) compounds.push(`${words[i]}-${words[i + 1]}`);
    if (i + 2 < words.length) compounds.push(`${words[i]}-${words[i + 1]}-${words[i + 2]}`);
  }
  if (compounds.length === 0) return null;

  let best: { pkg: PackageInfo; len: number; comp: string } | null = null;
  let tieAtMax = false;
  for (const p of packages) {
    let bestLen = 0;
    let bestComp = '';
    for (const slug of slugsOf(p)) {
      for (const c of compounds) {
        if (c.length >= 5 && slug.includes(c) && c.length > bestLen) {
          bestLen = c.length;
          bestComp = c;
        }
      }
    }
    if (bestLen === 0) continue;
    if (!best || bestLen > best.len) {
      best = { pkg: p, len: bestLen, comp: bestComp };
      tieAtMax = false;
    } else if (bestLen === best.len && p.dir !== best.pkg.dir) {
      tieAtMax = true;
    }
  }
  if (!best) return null;

  // A tie at the longest match is ambiguous → medium confidence (still safe: boost-only).
  const confidence = tieAtMax ? 0.6 : 1.0;
  return { pkg: best.pkg, confidence, label: confidence >= 1 ? 'high' : 'medium', matched: [best.comp] };
}
