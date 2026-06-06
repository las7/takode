import path from 'node:path';
import { relPosix } from '../../util/paths.js';
import type { RuntimeContext } from '../../context/RuntimeContext.js';

export interface ImpactedFile {
  path: string;
  refCount: number;
  viaSymbols: string[];
  isTest: boolean;
}

export interface ImpactResult {
  /** The file + exported symbols whose blast radius this is. */
  target: { file: string; symbols: string[] } | null;
  impactedFiles: ImpactedFile[];
  /** Subset of impacted files that are tests (the ones guarding the change). */
  tests: string[];
  summary: string;
  notes: string[];
}

/**
 * Proactive blast radius for an edit: given a file or a symbol you're about to
 * change, find the PRECISE call sites (TS LanguageService references, not grep)
 * across the repo, the tests guarding them, and the symbols involved. Answers
 * "what else must I touch?" before the agent edits — directly attacks missed call
 * sites on signature/contract changes.
 */
export function impactOf(ctx: RuntimeContext, input: { file?: string; symbol?: string }): ImpactResult {
  const { index, ts, root } = ctx;
  const notes: string[] = [];

  // Resolve the def file + the exported symbols to trace.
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
  if (!ts.available) notes.push('No TypeScript program available; references unavailable.');

  const absDef = path.join(root, defFile);
  const perFile = new Map<string, { count: number; via: Set<string> }>();
  for (const sym of symbols) {
    for (const ref of ts.findReferences(absDef, sym)) {
      const rel = relPosix(root, ref.file);
      if (rel === defFile) continue; // the definition file itself isn't "impacted"
      const slot = perFile.get(rel) ?? { count: 0, via: new Set<string>() };
      slot.count += ref.count;
      slot.via.add(sym);
      perFile.set(rel, slot);
    }
  }

  const impactedFiles: ImpactedFile[] = [...perFile.entries()]
    .map(([p, v]) => ({
      path: p,
      refCount: v.count,
      viaSymbols: [...v.via],
      isTest: index.file(p)?.isTest ?? false,
    }))
    .sort((a, b) => b.refCount - a.refCount || a.path.localeCompare(b.path));

  const tests = impactedFiles.filter((f) => f.isTest).map((f) => f.path);
  const nonTest = impactedFiles.filter((f) => !f.isTest);

  return {
    target: { file: defFile, symbols },
    impactedFiles,
    tests,
    summary:
      impactedFiles.length === 0
        ? `${defFile}: exported symbols (${symbols.slice(0, 4).join(', ')}) have no references elsewhere — change is local.`
        : `Changing ${symbols.slice(0, 3).join(', ')} in ${defFile} touches ${nonTest.length} file(s) + ${tests.length} test(s).`,
    notes,
  };
}
