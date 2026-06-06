import type { CodeSymbol } from '../lang/provider.js';
import type { LineRange } from '../git/git.js';

/**
 * Map changed line ranges to the top-level symbols they touch. A symbol "owns" the
 * lines from its declaration up to the next top-level symbol, so edits inside a
 * function body are attributed to that function (not just edits on its signature).
 */
/** The top-level symbol whose owned span (decl line → next decl) contains `line`. */
export function enclosingSymbol(symbols: CodeSymbol[], line: number): CodeSymbol | undefined {
  const sorted = [...symbols].sort((a, b) => a.line - b.line);
  let found: CodeSymbol | undefined;
  for (let i = 0; i < sorted.length; i++) {
    const sym = sorted[i];
    if (!sym || sym.line > line) break;
    const next = sorted[i + 1];
    const ownEnd = next ? next.line - 1 : Number.POSITIVE_INFINITY;
    if (line >= sym.line && line <= ownEnd) found = sym;
  }
  return found;
}

export function affectedSymbols(symbols: CodeSymbol[], ranges: LineRange[]): CodeSymbol[] {
  if (symbols.length === 0 || ranges.length === 0) return [];
  const sorted = [...symbols].sort((a, b) => a.line - b.line);
  const affected = new Set<CodeSymbol>();

  for (let i = 0; i < sorted.length; i++) {
    const sym = sorted[i];
    if (!sym) continue;
    const next = sorted[i + 1];
    const ownEnd = next ? next.line - 1 : Number.POSITIVE_INFINITY;
    for (const r of ranges) {
      // [r.start, r.end] intersects the symbol's owned span [sym.line, ownEnd]
      if (r.start <= ownEnd && r.end >= sym.line) {
        affected.add(sym);
        break;
      }
    }
  }
  return [...affected];
}
