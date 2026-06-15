import type { RuntimeContext } from '../../context/RuntimeContext.js';
import { inspectChange, type InspectResult } from '../inspect/index.js';
import { detectPackageManager, runScript, runBin } from '../../repo/packageManager.js';
import type { RepoIndex } from '../../repo/index.js';

export interface Recommendation {
  command: string;
  scope: 'scoped' | 'full';
  reason: string;
  /** Lower runs first (cheap → expensive). */
  priority: number;
}

export interface Skipped {
  what: string;
  reason: string;
}

export interface ValidateResult {
  recommendations: Recommendation[];
  skipped: Skipped[];
  changedFileCount: number;
  packageManager: string;
  summary: string;
  notes: string[];
}

const MAX_SCOPED_TESTS = 5;

/**
 * Recommend the commands to run before finishing — typecheck / scoped tests / lint
 * — derived from what actually changed, cheapest-first, each with a reason.
 * takode advises; the agent executes.
 */
export async function validateChange(ctx: RuntimeContext): Promise<ValidateResult> {
  const { index } = ctx;
  const inspect = await inspectChange(ctx);
  const pm = detectPackageManager(ctx.root);

  if (!inspect.isGitRepo || inspect.changedFiles.length === 0) {
    return {
      recommendations: [],
      skipped: [],
      changedFileCount: 0,
      packageManager: pm,
      summary: inspect.isGitRepo ? 'Working tree is clean — nothing to validate.' : 'Not a git repository.',
      notes: inspect.notes,
    };
  }

  const changedTsPaths = inspect.changedFiles
    .filter((f) => f.lang === 'typescript' && f.status !== 'deleted')
    .map((f) => f.path);
  const anyTsChanged = changedTsPaths.length > 0;
  const affectedAnySymbol = inspect.changedFiles.some((f) => f.affectedSymbols.length > 0);
  const changedExports = inspect.blastRadius.flatMap((b) => b.changedExports);
  const onlyTests = inspect.changedFiles.every((f) => index.file(f.path)?.isTest === true);
  const styleOnly = anyTsChanged && !affectedAnySymbol && inspect.newDiagnosticCount === 0;

  const recommendations: Recommendation[] = [];
  const skipped: Skipped[] = [];

  // 1. Typecheck — the cheapest correctness gate for multi-file TS changes.
  if (styleOnly) {
    skipped.push({
      what: 'typecheck',
      reason: 'No symbols touched and no new type errors — change looks cosmetic.',
    });
  } else if (anyTsChanged || inspect.newDiagnosticCount > 0) {
    const tc = index.scriptsByKind('typecheck')[0];
    recommendations.push({
      command: tc ? runScript(pm, tc.name) : runBin(pm, 'tsc', ['--noEmit']),
      scope: 'full',
      reason:
        inspect.newDiagnosticCount > 0
          ? `${inspect.newDiagnosticCount} new type error(s) were introduced; confirm the fix typechecks.`
          : 'TypeScript changed; type changes can break distant call sites.',
      priority: 1,
    });
  }

  // 2. Tests — scoped to the files that cover the change where possible.
  const testScript = index.scriptsByKind('test')[0];
  if (styleOnly) {
    skipped.push({ what: 'tests', reason: 'No semantic change detected.' });
  } else if (testScript) {
    const covering = coveringTests(index, inspect.changedFiles.map((f) => f.path));
    if (covering.length > 0 && covering.length <= MAX_SCOPED_TESTS) {
      recommendations.push({
        command: runScript(pm, testScript.name, covering),
        scope: 'scoped',
        reason: onlyTests
          ? `Only test files changed; run just them: ${covering.join(', ')}.`
          : `${covering.length} test file(s) cover the changed code: ${covering.join(', ')}.`,
        priority: 2,
      });
      if (!onlyTests) {
        skipped.push({
          what: 'full test suite',
          reason: `Only ${covering.length} test file(s) reach the change — running those instead.`,
        });
      }
    } else if (changedExports.length > 0 || anyTsChanged) {
      recommendations.push({
        command: runScript(pm, testScript.name),
        scope: 'full',
        reason:
          covering.length > MAX_SCOPED_TESTS
            ? `Many tests (${covering.length}) reach the change; run the full suite.`
            : 'Public surface changed but no covering tests were found; run the full suite.',
        priority: 2,
      });
    }
  } else {
    skipped.push({ what: 'tests', reason: 'No test script detected in package.json.' });
  }

  // 3. Lint — scoped to the changed files when the linter is eslint.
  const lintScript = index.scriptsByKind('lint')[0];
  if (lintScript && changedTsPaths.length > 0) {
    if (/\beslint\b/.test(lintScript.command)) {
      recommendations.push({
        command: runBin(pm, 'eslint', changedTsPaths),
        scope: 'scoped',
        reason: 'Lint just the changed files.',
        priority: 3,
      });
    } else {
      recommendations.push({
        command: runScript(pm, lintScript.name),
        scope: 'full',
        reason: 'Lint the project (linter does not support easy per-file scoping here).',
        priority: 3,
      });
    }
  }

  recommendations.sort((a, b) => a.priority - b.priority);

  return {
    recommendations,
    skipped,
    changedFileCount: inspect.changedFiles.length,
    packageManager: pm,
    summary: summarize(recommendations, inspect),
    notes: inspect.notes,
  };
}

/** Test files transitively reachable (via the importer graph) from any changed file. */
function coveringTests(index: RepoIndex, changedRel: string[]): string[] {
  const tests = new Set<string>();
  const seen = new Set<string>();
  const queue = [...changedRel];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur === undefined || seen.has(cur)) continue;
    seen.add(cur);
    if (index.file(cur)?.isTest) tests.add(cur);
    for (const importer of index.importersOf(cur)) {
      if (!seen.has(importer)) queue.push(importer);
    }
  }
  return [...tests];
}

function summarize(recs: Recommendation[], inspect: InspectResult): string {
  if (recs.length === 0) return 'No validation needed for this change.';
  const head =
    inspect.newDiagnosticCount > 0
      ? `${inspect.newDiagnosticCount} new error(s) to fix; then run:`
      : 'Recommended before finishing:';
  return `${head} ${recs.map((r) => r.command).join('  •  ')}`;
}
