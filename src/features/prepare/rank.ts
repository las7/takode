import type { RepoIndex, RepoFile } from '../../repo/index.js';
import type { QueryModel } from './query.js';
import { splitIdentifier } from './query.js';
import { splitPath } from '../../util/paths.js';
import type { LexHit } from '../../util/rg.js';

export interface RankedFile {
  path: string;
  score: number;
  reason: string;
  sources: string[];
}

export interface MatchedSymbol {
  name: string;
  kind: string;
  file: string;
  line: number;
  exported: boolean;
  strength: number;
}

export interface RankResult {
  files: RankedFile[];
  symbols: MatchedSymbol[];
  confidence: 'high' | 'medium' | 'low';
  lowConfidenceReason: string | null;
  boostedPaths: string[];
  suppressedPaths: string[];
}

/** Package-aware ranking context for monorepos (boost, never hard-filter). */
export interface RankScope {
  targetDir: string;
  confidence: number;
  packageDir: (relPath: string) => string | undefined;
}

const W = { sym: 0.42, path: 0.2, lex: 0.16, importExp: 0.1, agreement: 0.1 };
const EXACT_BONUS = 0.15; // an exact hit on a derived symbol name is the strongest signal
const AGREEMENT_CAP = 2; // diminishing returns past 3 agreeing sources
const PKG_BOOST = 0.2; // lift files in the inferred target package
const PKG_PENALTY = 0.12; // mildly down-rank files in other packages (never exact matches)
const MIN_BOOST_BASE = 0.05; // don't boost a near-zero in-package candidate (noise guard)
const HUB_THRESHOLD = 25;
const STRONG = 0.45;
const FLOOR = 0.2;
const MAX_FILES = 8;
const MAX_SYMBOLS = 10;

interface FileScore {
  file: RepoFile;
  symScore: number;
  pathScore: number;
  lexDensity: number;
  importExp: number;
  exactMatch: boolean;
  bestSymbol: string | null;
  matchedPathTerms: string[];
  matchedLexTerms: string[];
}

function kindBoost(kind: string, exported: boolean): number {
  let b = kind === 'interface' || kind === 'type' ? 0.85 : kind === 'unknown' ? 0.8 : 1.0;
  if (!exported) b *= 0.7;
  return b;
}

function isContiguousSubsequence(hay: string[], needle: string[]): boolean {
  if (needle.length === 0 || needle.length > hay.length) return false;
  for (let i = 0; i + needle.length <= hay.length; i++) {
    let ok = true;
    for (let j = 0; j < needle.length; j++) {
      if (hay[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

function isBarrelOrGenerated(p: string): boolean {
  const base = p.slice(p.lastIndexOf('/') + 1);
  if (base === 'index.ts' || base === 'index.tsx' || base === 'index.js') return true;
  if (/\.(gen|generated)\.[jt]sx?$/.test(base)) return true;
  if (/(^|\/)migrations?\//.test(p)) return true;
  return false;
}

export function rankFiles(
  index: RepoIndex,
  query: QueryModel,
  lexHits: Map<string, LexHit>,
  scope?: RankScope,
): RankResult {
  const groundedRoots = [...new Set(query.groundedTerms)];
  const breadthDenom = Math.max(1, groundedRoots.length);
  const entitySet = new Set(query.entityTerms);
  const hypExact = new Set(query.symbolHypotheses.map((h) => h.toLowerCase()));
  const hypTokens = query.symbolHypotheses.map(splitIdentifier).filter((t) => t.length > 0);

  let maxLex = 1;
  for (const hit of lexHits.values()) maxLex = Math.max(maxLex, hit.count);

  // IDF over the indexed corpus: a term matching few files is distinctive and its
  // matches should count for more (this is what makes grep good at rare literal
  // identifiers — captured here inside the multi-signal frame).
  const N = Math.max(1, index.allFiles().length);
  const df = new Map<string, number>();
  for (const hit of lexHits.values()) for (const t of hit.matchedTerms) df.set(t, (df.get(t) ?? 0) + 1);
  const idf = (t: string): number => Math.log((N + 1) / ((df.get(t) ?? 0) + 1)) + 1;
  let queryIdf = 0;
  for (const t of df.keys()) queryIdf += idf(t);

  const scores = new Map<string, FileScore>();
  const matchedSymbols: MatchedSymbol[] = [];

  for (const file of index.allFiles()) {
    if (file.isTest) continue;

    // --- S1 symbol-name match ---
    let symScore = 0;
    let exactMatch = false;
    let bestSymbol: string | null = null;
    for (const sym of file.symbols) {
      const symTokens = splitIdentifier(sym.name);
      const lower = sym.name.toLowerCase();
      let strength = 0;
      let exact = false;
      if (hypExact.has(lower)) {
        strength = 1.0;
        exact = true;
      } else if (hypTokens.some((h) => isContiguousSubsequence(symTokens, h))) strength = 0.7;
      else if (groundedRoots.length > 0 && groundedRoots.every((g) => tokenMatches(symTokens, g))) {
        strength = 0.55;
      }
      if (strength === 0) continue;
      const eff = strength * kindBoost(sym.kind, sym.exported);
      if (eff > symScore) {
        symScore = eff;
        bestSymbol = sym.name;
      }
      if (exact) exactMatch = true;
      if (strength >= 0.55) {
        matchedSymbols.push({
          name: sym.name,
          kind: sym.kind,
          file: file.path,
          line: sym.line,
          exported: sym.exported,
          strength: eff,
        });
      }
    }

    // --- S3 path match ---
    const segs = splitPath(file.path);
    const pathTokenSet = new Set(segs.flatMap(splitIdentifier));
    const matchedPathTerms = groundedRoots.filter((g) => tokenMatches([...pathTokenSet], g));
    const lastSeg = segs[segs.length - 1] ?? '';
    const lastTokens = new Set(splitIdentifier(lastSeg));
    const inDir = matchedPathTerms.some((g) => !lastTokens.has(g));
    let pathScore = matchedPathTerms.length / breadthDenom;
    if (inDir) pathScore *= 1.3;
    pathScore = Math.min(1, pathScore);

    // --- S2 lexical density (IDF-weighted: rare terms dominate) ---
    const hit = lexHits.get(file.path);
    let lexDensity = 0;
    let matchedLexTerms: string[] = [];
    if (hit) {
      matchedLexTerms = hit.matchedTerms;
      let fileIdf = 0;
      for (const t of hit.matchedTerms) fileIdf += idf(t);
      const idfShare = queryIdf > 0 ? Math.min(1, fileIdf / queryIdf) : 0;
      const depth = Math.log1p(hit.count) / Math.log1p(maxLex);
      lexDensity = idfShare * (0.6 + 0.4 * depth);
    }

    if (symScore === 0 && pathScore === 0 && lexDensity === 0) continue;
    scores.set(file.path, {
      file,
      symScore,
      pathScore,
      lexDensity,
      importExp: 0,
      exactMatch,
      bestSymbol,
      matchedPathTerms,
      matchedLexTerms,
    });
  }

  // --- S4 import-graph 1-hop expansion (damped) ---
  const baseOf = (fs: FileScore): number =>
    W.sym * fs.symScore + W.path * fs.pathScore + W.lex * fs.lexDensity;
  for (const fs of [...scores.values()]) {
    if (baseOf(fs) < STRONG) continue;
    const neighbors = new Set([...fs.file.resolvedImports, ...index.importersOf(fs.file.path)]);
    for (const nb of neighbors) {
      const nbFile = index.file(nb);
      if (!nbFile || nbFile.isTest) continue;
      const nbTokens = new Set([
        ...splitPath(nb).flatMap(splitIdentifier),
        ...nbFile.symbols.flatMap((s) => splitIdentifier(s.name)),
      ]);
      const shares = [...entitySet].some((t) => nbTokens.has(t));
      const already = scores.get(nb);
      if (!shares && !already) continue;
      const contribution = 0.4 * baseOf(fs);
      const target =
        already ??
        ({
          file: nbFile,
          symScore: 0,
          pathScore: 0,
          lexDensity: 0,
          importExp: 0,
          exactMatch: false,
          bestSymbol: null,
          matchedPathTerms: [],
          matchedLexTerms: [],
        } satisfies FileScore);
      target.importExp = Math.max(target.importExp, contribution);
      scores.set(nb, target);
    }
  }

  // --- final scoring + guardrails ---
  const ranked: RankedFile[] = [];
  const boostedPaths: string[] = [];
  const suppressedPaths: string[] = [];
  for (const fs of scores.values()) {
    // Agreement counts only the primary signals (symbol/path/lexical); a damped
    // import-expansion boost should not inflate the agreement bonus on its own.
    const primary: string[] = [];
    if (fs.symScore > 0) primary.push('symbol');
    if (fs.pathScore > 0) primary.push('path');
    if (fs.lexDensity > 0) primary.push('lexical');
    const sources = [...primary];
    if (fs.importExp > 0) sources.push('import');

    let score =
      W.sym * fs.symScore +
      W.path * fs.pathScore +
      W.lex * fs.lexDensity +
      W.importExp * fs.importExp +
      W.agreement * Math.min(AGREEMENT_CAP, Math.max(0, primary.length - 1));
    if (fs.exactMatch) score += EXACT_BONUS;

    const inDegree = index.importersOf(fs.file.path).length;
    if (inDegree > HUB_THRESHOLD && fs.symScore < 0.7) {
      score -= 0.3 * Math.min(1, inDegree / 200);
    }
    // Penalize barrels/generated files UNLESS they actually match what's sought
    // (e.g. an index.ts that re-exports the target symbol shouldn't be buried).
    if (isBarrelOrGenerated(fs.file.path) && !fs.exactMatch && fs.lexDensity < 0.5) {
      score -= 0.4;
    }
    // A lexical-only match on COMMON terms is the "just grep" noise case — cap it.
    // A lexical-only match driven by a rare/distinctive term (high lexDensity) is
    // genuine signal and is left to rank.
    if (primary.length === 1 && primary[0] === 'lexical' && fs.lexDensity < 0.55) {
      score = Math.min(score, 0.45);
    }

    // Package-aware boost (monorepos): lift the target package, mildly down-rank
    // other packages — but never penalize a genuine exact symbol match elsewhere,
    // and never *rescue* a near-zero in-package candidate just for being in-package
    // (guardrail against boosting distractors into the top-5).
    if (scope) {
      const pdir = scope.packageDir(fs.file.path);
      const primarySignal = W.sym * fs.symScore + W.path * fs.pathScore + W.lex * fs.lexDensity;
      if (pdir === scope.targetDir && primarySignal >= MIN_BOOST_BASE) {
        score += PKG_BOOST * scope.confidence;
        boostedPaths.push(fs.file.path);
      } else if (pdir !== undefined && pdir !== scope.targetDir && !fs.exactMatch) {
        score -= PKG_PENALTY * scope.confidence;
        suppressedPaths.push(fs.file.path);
      }
    }

    score = Math.max(0, Math.min(1, score));
    if (score < FLOOR) continue;
    ranked.push({ path: fs.file.path, score, reason: buildReason(fs, sources), sources });
  }

  ranked.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));

  // gap-cut: stop at a score cliff (next < 0.6 × previous)
  const files: RankedFile[] = [];
  let prev = 0;
  for (const r of ranked) {
    if (files.length >= MAX_FILES) break;
    if (files.length > 0 && r.score < 0.6 * prev) break;
    files.push(r);
    prev = r.score;
  }

  // dedupe + cap symbols
  const symByKey = new Map<string, MatchedSymbol>();
  for (const s of matchedSymbols) {
    const key = `${s.name}@${s.file}`;
    const cur = symByKey.get(key);
    if (!cur || s.strength > cur.strength) symByKey.set(key, s);
  }
  const symbols = [...symByKey.values()]
    .sort((a, b) => b.strength - a.strength || a.name.localeCompare(b.name))
    .slice(0, MAX_SYMBOLS);

  const { confidence, lowConfidenceReason } = assessConfidence(query, files);
  return { files, symbols, confidence, lowConfidenceReason, boostedPaths, suppressedPaths };
}

function singularToken(t: string): string {
  if (/ies$/.test(t)) return t.slice(0, -3) + 'y';
  if (/[^s]s$/.test(t)) return t.slice(0, -1);
  return t;
}

function pluralToken(t: string): string {
  if (/[^aeiou]y$/.test(t)) return t.slice(0, -1) + 'ies';
  if (/(s|x|z|ch|sh)$/.test(t)) return t + 'es';
  return t + 's';
}

/** True if a term (or its singular/plural form) is present in `tokens`. */
function tokenMatches(tokens: string[], term: string): boolean {
  const set = new Set(tokens);
  return set.has(term) || set.has(singularToken(term)) || set.has(pluralToken(term));
}

function buildReason(fs: FileScore, sources: string[]): string {
  const parts: string[] = [];
  if (fs.symScore > 0 && fs.bestSymbol) parts.push(`defines ${fs.bestSymbol}`);
  if (fs.pathScore > 0 && fs.matchedPathTerms.length) {
    parts.push(`path matches ${fs.matchedPathTerms.join('+')}`);
  }
  if (fs.lexDensity > 0 && fs.matchedLexTerms.length) {
    parts.push(`mentions ${fs.matchedLexTerms.join('+')}`);
  }
  if (fs.importExp > 0 && parts.length === 0) parts.push('1-hop from a strong match');
  else if (fs.importExp > 0) parts.push('linked to a strong match');
  return parts.join('; ') || `matched (${sources.join(', ')})`;
}

function assessConfidence(
  query: QueryModel,
  files: RankedFile[],
): { confidence: RankResult['confidence']; lowConfidenceReason: string | null } {
  if (query.groundedTerms.length === 0) {
    return {
      confidence: 'low',
      lowConfidenceReason: `No query terms (${query.entityTerms.slice(0, 4).join(', ')}) match the repo's symbols or directories — this may be a new concept.`,
    };
  }
  if (files.length < 2) {
    return {
      confidence: 'low',
      lowConfidenceReason: 'Fewer than 2 confident files matched; results may be incomplete.',
    };
  }
  const strong = files.filter((f) => f.score >= STRONG).length;
  return { confidence: strong >= 2 ? 'high' : 'medium', lowConfidenceReason: null };
}
