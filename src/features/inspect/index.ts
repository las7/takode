import path from 'node:path';
import type { RuntimeContext } from '../../context/RuntimeContext.js';
import { affectedSymbols } from '../../repo/affected.js';
import type { ChangeStatus } from '../../git/git.js';
import type { DiagCategory } from '../../providers/typescript/diagnostics.js';

export interface AffectedSymbol {
  name: string;
  kind: string;
  line: number;
  exported: boolean;
}

export interface InspectChangedFile {
  path: string;
  status: ChangeStatus;
  lang: string | null;
  affectedSymbols: AffectedSymbol[];
}

export interface BlastRadiusEntry {
  file: string;
  /** Exported symbols that were touched (the public surface that moved). */
  changedExports: string[];
  /** Files that import the changed file. */
  importers: string[];
}

export interface InspectDiagnostic {
  file: string;
  code: number;
  category: DiagCategory;
  severity: string;
  message: string;
  line: number;
  character: number;
}

export interface InspectResult {
  isGitRepo: boolean;
  changedFiles: InspectChangedFile[];
  blastRadius: BlastRadiusEntry[];
  newDiagnostics: InspectDiagnostic[];
  newDiagnosticCount: number;
  byCategory: Record<string, number>;
  baselineExists: boolean;
  baselineSize: number;
  diagnosticsScopeSize: number;
  notes: string[];
  summary: string;
}

/**
 * Inspect the working tree: changed files → affected symbols → blast radius →
 * NEW (vs baseline) TypeScript diagnostics over the scoped set (changed ∪ importers).
 */
export async function inspectChange(ctx: RuntimeContext): Promise<InspectResult> {
  const { root, git, index, ts, baseline } = ctx;
  const notes: string[] = [];

  if (!(await git.isRepo())) {
    return empty(false, baseline, ['Not a git repository; cannot inspect working-tree changes.']);
  }

  const changed = await git.changedFiles();
  if (changed.length === 0) {
    return empty(true, baseline, ['Working tree is clean — no changes to inspect.']);
  }

  const changedFiles: InspectChangedFile[] = [];
  const blastRadius: BlastRadiusEntry[] = [];
  const tsChangedAbs: string[] = [];
  const importerRel = new Set<string>();
  let nonTsChanged = 0;

  for (const cf of changed) {
    const file = index.file(cf.path);
    const lang = file?.lang ?? null;

    let affected: AffectedSymbol[] = [];
    if (file && cf.status !== 'deleted') {
      if (cf.status === 'modified') {
        const ranges = await git.changedLineRanges(cf.path);
        affected = affectedSymbols(file.symbols, ranges).map(toAffected);
      } else {
        // added / untracked / renamed: treat the whole file as affected
        affected = file.symbols.map(toAffected);
      }
    }
    changedFiles.push({ path: cf.path, status: cf.status, lang, affectedSymbols: affected });

    const importers = index.importersOf(cf.path);
    if (importers.length > 0) {
      const changedExports = affected.filter((a) => a.exported).map((a) => a.name);
      blastRadius.push({ file: cf.path, changedExports, importers });
      for (const imp of importers) importerRel.add(imp);
    }

    if (cf.status !== 'deleted') {
      if (lang === 'typescript') tsChangedAbs.push(path.join(root, cf.path));
      else if (lang !== null) nonTsChanged++;
    }
  }

  // Scoped diagnostics: changed TS files ∪ TS importers of changed files.
  const scopeAbs = new Set<string>(tsChangedAbs);
  for (const rel of importerRel) {
    if (index.file(rel)?.lang === 'typescript') scopeAbs.add(path.join(root, rel));
  }
  const scope = [...scopeAbs];

  ts.ensureFiles(scope);
  ts.invalidate(scope);
  const errors = ts.getDiagnostics(scope).filter((d) => d.severity === 'error');
  const newDiags = baseline.exists ? baseline.filterNew(errors) : errors;

  if (!baseline.exists) {
    notes.push(
      'No baseline found — run `takode init` to capture one. Reported diagnostics may include pre-existing errors.',
    );
  }
  if (nonTsChanged > 0) {
    notes.push(
      `${nonTsChanged} changed non-TypeScript file(s): structural analysis only (type diagnostics are TypeScript-only in v0).`,
    );
  }

  const inspectDiags: InspectDiagnostic[] = newDiags.map((d) => ({
    file: relOf(root, d.file),
    code: d.code,
    category: d.category,
    severity: d.severity,
    message: d.message,
    line: d.line,
    character: d.character,
  }));

  const byCategory: Record<string, number> = {};
  for (const d of inspectDiags) byCategory[d.category] = (byCategory[d.category] ?? 0) + 1;

  return {
    isGitRepo: true,
    changedFiles,
    blastRadius,
    newDiagnostics: inspectDiags,
    newDiagnosticCount: inspectDiags.length,
    byCategory,
    baselineExists: baseline.exists,
    baselineSize: baseline.size,
    diagnosticsScopeSize: scope.length,
    notes,
    summary: summarize(changedFiles, blastRadius, inspectDiags),
  };
}

function toAffected(s: { name: string; kind: string; line: number; exported: boolean }): AffectedSymbol {
  return { name: s.name, kind: s.kind, line: s.line, exported: s.exported };
}

function relOf(root: string, abs: string): string {
  if (!abs) return '';
  const rel = path.relative(root, abs);
  return rel.split(path.sep).join('/');
}

function summarize(
  changedFiles: InspectChangedFile[],
  blast: BlastRadiusEntry[],
  diags: InspectDiagnostic[],
): string {
  const parts: string[] = [`${changedFiles.length} changed file(s)`];
  if (diags.length === 0) parts.push('no new TypeScript errors');
  else {
    const cats = Object.entries(
      diags.reduce<Record<string, number>>((acc, d) => {
        acc[d.category] = (acc[d.category] ?? 0) + 1;
        return acc;
      }, {}),
    )
      .map(([c, n]) => `${n} ${c}`)
      .join(', ');
    parts.push(`${diags.length} new TypeScript error(s) (${cats})`);
  }
  const withImporters = blast.filter((b) => b.importers.length > 0).length;
  if (withImporters > 0) parts.push(`${withImporters} changed file(s) have importers (blast radius)`);
  return parts.join('; ') + '.';
}

function empty(isGitRepo: boolean, baseline: RuntimeContext['baseline'], notes: string[]): InspectResult {
  return {
    isGitRepo,
    changedFiles: [],
    blastRadius: [],
    newDiagnostics: [],
    newDiagnosticCount: 0,
    byCategory: {},
    baselineExists: baseline.exists,
    baselineSize: baseline.size,
    diagnosticsScopeSize: 0,
    notes,
    summary: notes[0] ?? 'Nothing to inspect.',
  };
}
