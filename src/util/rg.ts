import { promises as fs } from 'node:fs';
import path from 'node:path';
import { exec } from './exec.js';

export interface LexHit {
  /** Repo-relative posix path. */
  file: string;
  /** Total match count across all terms. */
  count: number;
  /** Distinct terms (lowercased) that matched in this file. */
  matchedTerms: string[];
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

let rgChecked: boolean | undefined;
async function hasRipgrep(): Promise<boolean> {
  if (rgChecked !== undefined) return rgChecked;
  try {
    const r = await exec('rg', ['--version'], { timeoutMs: 5000 });
    rgChecked = r.code === 0;
  } catch {
    rgChecked = false;
  }
  return rgChecked;
}

/**
 * Word-boundary, case-insensitive search for any of `terms`, aggregated per file.
 * Uses ripgrep when available (fast), else a deterministic JS scan over the indexed
 * files. Results are restricted to `indexedRel` (the repo map's file set).
 */
export async function lexicalSearch(
  root: string,
  terms: string[],
  indexedRel: string[],
): Promise<Map<string, LexHit>> {
  const unique = [...new Set(terms.map((t) => t.toLowerCase()).filter((t) => t.length >= 2))];
  if (unique.length === 0) return new Map();
  const indexed = new Set(indexedRel);
  if (await hasRipgrep()) {
    try {
      return await searchWithRg(root, unique, indexed);
    } catch {
      // fall through to JS scan
    }
  }
  return searchWithJs(root, unique, indexedRel);
}

async function searchWithRg(
  root: string,
  terms: string[],
  indexed: Set<string>,
): Promise<Map<string, LexHit>> {
  const args = ['--json', '-i', '-F', '-w'];
  for (const t of terms) args.push('-e', t);
  const res = await exec('rg', args, { cwd: root, timeoutMs: 20000 });
  // rg exits 1 when there are no matches — that's not an error for us.
  const hits = new Map<string, LexHit>();
  for (const line of res.stdout.split('\n')) {
    if (!line.startsWith('{')) continue;
    let evt: unknown;
    try {
      evt = JSON.parse(line);
    } catch {
      continue;
    }
    const m = evt as {
      type?: string;
      data?: { path?: { text?: string }; submatches?: { match?: { text?: string } }[] };
    };
    if (m.type !== 'match' || !m.data?.path?.text) continue;
    const rel = m.data.path.text.split(path.sep).join('/');
    if (!indexed.has(rel)) continue;
    const hit = hits.get(rel) ?? { file: rel, count: 0, matchedTerms: [] };
    const matched = new Set(hit.matchedTerms);
    for (const sm of m.data.submatches ?? []) {
      const text = sm.match?.text?.toLowerCase();
      if (text) matched.add(text);
      hit.count += 1;
    }
    hit.matchedTerms = [...matched];
    hits.set(rel, hit);
  }
  return hits;
}

async function searchWithJs(
  root: string,
  terms: string[],
  indexedRel: string[],
): Promise<Map<string, LexHit>> {
  const regexes = terms.map((t) => ({ term: t, re: new RegExp(`\\b${escapeRegExp(t)}\\b`, 'gi') }));
  const hits = new Map<string, LexHit>();
  for (const rel of indexedRel) {
    let content: string;
    try {
      content = await fs.readFile(path.join(root, rel), 'utf8');
    } catch {
      continue;
    }
    let count = 0;
    const matched: string[] = [];
    for (const { term, re } of regexes) {
      const m = content.match(re);
      if (m && m.length > 0) {
        count += m.length;
        matched.push(term);
      }
    }
    if (count > 0) hits.set(rel, { file: rel, count, matchedTerms: matched });
  }
  return hits;
}
