import path from 'node:path';
import { relPosix } from '../../util/paths.js';
import { lexicalSearch } from '../../util/rg.js';
import type { RuntimeContext } from '../../context/RuntimeContext.js';

export interface ImpactedFile {
  path: string;
  refCount: number;
  viaSymbols: string[];
  isTest: boolean;
  /** true: found via precise TS references; false: textual (lexical) hit only. */
  precise: boolean;
}

export interface ImpactResult {
  target: { file: string; symbols: string[] } | null;
  impactedFiles: ImpactedFile[];
  tests: string[];
  summary: string;
  notes: string[];
}

/**
 * Proactive blast radius for an edit: PRECISE call sites (TS LanguageService
 * references) UNIONED with a lexical search of the symbol names, so it is never
 * worse than grep (catches textual call sites even in files outside the TS program)
 * and adds precision/structure on top. Each file is flagged precise vs textual.
 */
export async function impactOf(
  ctx: RuntimeContext,
  input: { file?: string; symbol?: string },
): Promise<ImpactResult> {
  const { index, ts, root } = ctx;
  const notes: string[] = [];

  let defFile: string | undefined;
  let symbols: string[] = [];
  if (input.file) {
    defFile = input.file;
    const f = index.file(defFile);
    const exported = (f?.symbols ?? []).filter((s) => s.exported).map((s) => s.name);
    symbols = input.symbol ? exported.filter((n) => n === input.symbol) : exported;
  } else if (input.symbol) {
    for (const f of index.allFiles()) {
      if (f.symbols.some((s) => s.exported && s.name === input.symbol)) {
        defFile = f.path;
        symbols = [input.symbol];
        break;
      }
    }
  }

  if (!defFile || symbols.length === 0) {
    return {
      target: null,
      impactedFiles: [],
      tests: [],
      summary: input.symbol
        ? `No exported symbol "${input.symbol}" found in the index.`
        : 'Provide a file or symbol to trace impact for.',
      notes,
    };
  }

  const absDef = path.join(root, defFile);
  const perFile = new Map<string, { count: number; via: Set<string>; precise: boolean }>();

  // 1) precise references (LanguageService)
  if (ts.available) {
    for (const sym of symbols) {
      for (const ref of ts.findReferences(absDef, sym)) {
        const rel = relPosix(root, ref.file);
        if (rel === defFile) continue;
        const slot = perFile.get(rel) ?? { count: 0, via: new Set<string>(), precise: true };
        slot.count += ref.count;
        slot.via.add(sym);
        slot.precise = true;
        perFile.set(rel, slot);
      }
    }
  } else {
    notes.push('No TypeScript program; results are textual (lexical) only.');
  }

  // 2) lexical union — never miss a textual call site (e.g. files outside the program)
  const lexLower = new Map(symbols.map((s) => [s.toLowerCase(), s]));
  const lex = await lexicalSearch(root, symbols, index.allFiles().map((f) => f.path));
  for (const [rel, hit] of lex) {
    if (rel === defFile || perFile.has(rel)) continue;
    perFile.set(rel, {
      count: hit.count,
      via: new Set(hit.matchedTerms.map((t) => lexLower.get(t) ?? t)),
      precise: false,
    });
  }

  const impactedFiles: ImpactedFile[] = [...perFile.entries()]
    .map(([p, v]) => ({
      path: p,
      refCount: v.count,
      viaSymbols: [...v.via],
      isTest: index.file(p)?.isTest ?? false,
      precise: v.precise,
    }))
    .sort(
      (a, b) =>
        Number(b.precise) - Number(a.precise) || b.refCount - a.refCount || a.path.localeCompare(b.path),
    );

  const tests = impactedFiles.filter((f) => f.isTest).map((f) => f.path);
  const nonTest = impactedFiles.filter((f) => !f.isTest);
  const preciseN = impactedFiles.filter((f) => f.precise).length;

  return {
    target: { file: defFile, symbols },
    impactedFiles,
    tests,
    summary:
      impactedFiles.length === 0
        ? `${defFile}: exported symbols (${symbols.slice(0, 4).join(', ')}) have no references elsewhere — change is local.`
        : `Changing ${symbols.slice(0, 3).join(', ')} in ${defFile} touches ${nonTest.length} file(s) + ${tests.length} test(s) (${preciseN} precise, ${impactedFiles.length - preciseN} textual).`,
    notes,
  };
}
