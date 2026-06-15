import type { RuntimeContext } from '../../context/RuntimeContext.js';
import { searchLines } from '../../util/rg.js';
import { enclosingSymbol } from '../../repo/affected.js';
import { packageOf } from '../../repo/workspace.js';

export interface SearchMatch {
  line: number;
  text: string;
  /** Enclosing top-level symbol, if any (this is what raw grep can't tell you). */
  symbol: string | null;
  symbolKind: string | null;
}

export interface SearchFile {
  path: string;
  lang: string | null;
  isTest: boolean;
  /** Workspace package (monorepos), if any. */
  pkg: string | null;
  matchCount: number;
  matches: SearchMatch[];
}

export interface SearchResult {
  query: string;
  totalMatches: number;
  files: SearchFile[];
  truncated: boolean;
  summary: string;
}

const MAX_FILES = 20;
const MAX_PER_FILE = 8;
const MAX_TOTAL = 300;

/**
 * grep, subsumed and enriched: lexical search where every hit carries its
 * enclosing symbol, the file's role (test/source), and its workspace package —
 * grouped by file and de-noised (source files only). One call replaces "grep, then
 * open files to figure out what each match is."
 */
export async function search(
  ctx: RuntimeContext,
  input: { query: string; ignoreCase?: boolean; fixed?: boolean },
): Promise<SearchResult> {
  const { index, root, workspace } = ctx;
  const allRel = index.allFiles().map((f) => f.path);
  const matches = await searchLines(root, input.query, allRel, {
    ignoreCase: input.ignoreCase,
    fixed: input.fixed,
    maxMatches: MAX_TOTAL,
  });

  const byFile = new Map<string, SearchMatch[]>();
  for (const m of matches) {
    const file = index.file(m.file);
    const sym = file ? enclosingSymbol(file.symbols, m.line) : undefined;
    const list = byFile.get(m.file) ?? [];
    if (list.length < MAX_PER_FILE) {
      list.push({
        line: m.line,
        text: m.text.trim().slice(0, 200),
        symbol: sym?.name ?? null,
        symbolKind: sym?.kind ?? null,
      });
    }
    byFile.set(m.file, list);
  }

  const files: SearchFile[] = [...byFile.entries()]
    .map(([p, ms]) => {
      const f = index.file(p);
      return {
        path: p,
        lang: f?.lang ?? null,
        isTest: f?.isTest ?? false,
        pkg: workspace.packages.length ? (packageOf(workspace.packages, p)?.dir ?? null) : null,
        matchCount: ms.length,
        matches: ms,
      };
    })
    // source before tests, then by match count
    .sort((a, b) => Number(a.isTest) - Number(b.isTest) || b.matchCount - a.matchCount || a.path.localeCompare(b.path));

  const truncated = files.length > MAX_FILES || matches.length >= MAX_TOTAL;
  const capped = files.slice(0, MAX_FILES);
  return {
    query: input.query,
    totalMatches: matches.length,
    files: capped,
    truncated,
    summary: `"${input.query}": ${matches.length} match(es) in ${byFile.size} file(s)${truncated ? ' (truncated)' : ''}.`,
  };
}
