import type { RuntimeContext } from '../../context/RuntimeContext.js';
import type { RepoIndex } from '../../repo/index.js';
import { buildQueryModel, splitIdentifier, type QueryModel } from './query.js';
import { rankFiles, type RankResult, type RankScope } from './rank.js';
import { detectConventions, type Convention } from './conventions.js';
import { inferTargetPackage } from './workspaceScope.js';
import { packageOf } from '../../repo/workspace.js';
import { lexicalSearch } from '../../util/rg.js';
import { splitPath } from '../../util/paths.js';
import { detectPackageManager, runScript, runBin } from '../../repo/packageManager.js';

export interface PrepareFile {
  path: string;
  score: number;
  reason: string;
  sources: string[];
}
export interface PrepareSymbol {
  name: string;
  kind: string;
  file: string;
  line: number;
  reason: string;
}
export interface PrepareTest {
  path: string;
  reason: string;
}
export interface PrepareValidation {
  cmd: string;
  why: string;
}
export interface PrepareResult {
  task: string;
  confidence: 'high' | 'medium' | 'low';
  queryUnderstanding: { entities: string[]; expandedSymbols: string[]; actionVerb: string | null };
  files: PrepareFile[];
  symbols: PrepareSymbol[];
  tests: PrepareTest[];
  conventions: Convention[];
  validation: PrepareValidation[];
  lowConfidenceReason: string | null;
  workspace: {
    detected: boolean;
    target_package: string | null;
    package_confidence: string;
    boosted: string[];
    suppressed: string[];
  };
  summary: string;
}

/**
 * Answer "what files, symbols, tests, and conventions matter for this task?" with a
 * deterministic, multi-signal, EXPLAINED ranking that beats grep. The make-or-break
 * tool: it must be focused and non-obvious, not a match dump.
 */
export async function prepareTask(ctx: RuntimeContext, task: string): Promise<PrepareResult> {
  const { index, root } = ctx;
  const query = buildQueryModel(task, index);
  const allRel = index.allFiles().map((f) => f.path);
  const lexHits = await lexicalSearch(root, query.entityTerms, allRel);

  // Package-aware ranking for monorepos: infer the target package from the prompt.
  // Include adjacent-word COMPOUNDS so a multi-word package name ("vue query" →
  // "vue-query") matches its unique dir token instead of tying with siblings.
  const words = task.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  const promptTokens = new Set<string>(query.entityTerms);
  for (const w of words) if (w.length >= 3) promptTokens.add(w);
  for (let i = 0; i + 1 < words.length; i++) {
    promptTokens.add(`${words[i]}-${words[i + 1]}`);
    promptTokens.add(`${words[i]}${words[i + 1]}`);
  }
  const target = inferTargetPackage(ctx.workspace.packages, promptTokens);
  const scope: RankScope | undefined = target
    ? {
        targetDir: target.pkg.dir,
        confidence: target.confidence,
        packageDir: (p: string) => packageOf(ctx.workspace.packages, p)?.dir,
      }
    : undefined;

  const rank = rankFiles(index, query, lexHits, scope);
  const conventions = detectConventions(index, query, rank);
  const tests = pickTests(index, rank.files.map((f) => f.path), query);
  const validation = buildValidation(ctx, tests);

  return {
    task,
    confidence: rank.confidence,
    queryUnderstanding: {
      entities: query.groundedTerms.length > 0 ? query.groundedTerms : query.entityTerms.slice(0, 6),
      expandedSymbols: query.symbolHypotheses.slice(0, 12),
      actionVerb: query.actionVerb,
    },
    files: rank.files,
    symbols: rank.symbols.map((s) => ({
      name: s.name,
      kind: s.kind,
      file: s.file,
      line: s.line,
      reason:
        s.strength >= 1
          ? 'exact name match for the task'
          : s.strength >= 0.7
            ? 'partial name match for the task'
            : 'all task terms appear in the name',
    })),
    tests,
    conventions,
    validation,
    lowConfidenceReason: rank.lowConfidenceReason,
    workspace: {
      detected: ctx.workspace.isMonorepo,
      target_package: target?.pkg.dir ?? null,
      package_confidence: target?.label ?? 'none',
      boosted: rank.boostedPaths.slice(0, 8),
      suppressed: rank.suppressedPaths.slice(0, 8),
    },
    summary: summarize(task, rank),
  };
}

function base(p: string): string {
  return p.slice(p.lastIndexOf('/') + 1);
}

function pickTests(index: RepoIndex, topPaths: string[], query: QueryModel): PrepareTest[] {
  const best = new Map<string, { score: number; reason: string }>();
  const add = (path: string, score: number, reason: string): void => {
    const cur = best.get(path);
    if (!cur || score > cur.score) best.set(path, { score, reason });
  };

  // reverse importer walk: tests that (transitively) import a top file
  const seen = new Set<string>();
  const queue = [...topPaths];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur === undefined || seen.has(cur)) continue;
    seen.add(cur);
    if (index.file(cur)?.isTest) add(cur, 0.8, 'imports a relevant file');
    for (const imp of index.importersOf(cur)) if (!seen.has(imp)) queue.push(imp);
  }

  // co-located tests next to a top file
  for (const p of topPaths) {
    const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
    const stem = base(p).replace(/\.[^.]+$/, '');
    for (const t of index.testFiles()) {
      const tdir = t.path.includes('/') ? t.path.slice(0, t.path.lastIndexOf('/')) : '';
      if (tdir === dir && base(t.path).startsWith(stem)) {
        add(t.path, 1.0, `co-located with ${base(p)}`);
      }
    }
  }

  // test filename matches the task's domain terms
  const grounded = new Set(query.groundedTerms);
  for (const t of index.testFiles()) {
    const toks = new Set(splitPath(t.path).flatMap(splitIdentifier));
    if ([...grounded].some((g) => toks.has(g))) add(t.path, 0.7, 'test name matches the task');
  }

  return [...best.entries()]
    .map(([path, v]) => ({ path, reason: v.reason, score: v.score }))
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
    .slice(0, 5)
    .map(({ path, reason }) => ({ path, reason }));
}

function buildValidation(ctx: RuntimeContext, tests: PrepareTest[]): PrepareValidation[] {
  const { index } = ctx;
  const pm = detectPackageManager(ctx.root);
  const out: PrepareValidation[] = [];

  const tc = index.scriptsByKind('typecheck')[0];
  out.push({
    cmd: tc ? runScript(pm, tc.name) : runBin(pm, 'tsc', ['--noEmit']),
    why: 'cheapest correctness gate for a multi-file TypeScript change',
  });

  const testScript = index.scriptsByKind('test')[0];
  if (testScript) {
    const paths = tests.map((t) => t.path);
    if (paths.length > 0 && paths.length <= 5) {
      out.push({
        cmd: runScript(pm, testScript.name, paths),
        why: `scoped to the likely-affected tests: ${paths.join(', ')}`,
      });
    } else {
      out.push({ cmd: runScript(pm, testScript.name), why: 'run the suite covering this area' });
    }
  }
  return out;
}

function summarize(task: string, rank: RankResult): string {
  if (rank.files.length === 0) {
    return `No confident matches for "${task}". ${rank.lowConfidenceReason ?? ''}`.trim();
  }
  const top = rank.files.slice(0, 3).map((f) => f.path).join(', ');
  return `For "${task}" (${rank.confidence} confidence): start with ${top}.`;
}
