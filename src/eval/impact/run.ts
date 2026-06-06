import path from 'node:path';
import { promises as fs } from 'node:fs';
import { exec } from '../../util/exec.js';
import { buildContext } from '../../context/RuntimeContext.js';
import { impactOf } from '../../features/impact/index.js';
import { lexicalSearch } from '../../util/rg.js';
import { mean } from '../metrics.js';
import { isTestPath } from '../repo/cases.js';
import type { Benchmark, BenchItem } from '../bench/schema.js';

/**
 * Experiment: from the file you're editing, do you find the OTHER files the change
 * touched? Seed = the changed file with the most exported symbols; ground truth =
 * the item's other non-test changed files (the call sites). takode (precise TS
 * references) vs grep (word-boundary search of the seed's exported symbol names).
 */
function flag(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const repoDir = path.resolve(process.argv[2] ?? '.');
const benchPath = path.resolve(flag('--bench') ?? 'src/eval/bench/benchmark.json');
const repoName = flag('--repo') ?? path.basename(repoDir);
const asJson = process.argv.includes('--json');

const bench = JSON.parse(await fs.readFile(benchPath, 'utf8')) as Benchmark;
const items: BenchItem[] = bench.items.filter((i) => i.repo === repoName);
const original = (await exec('git', ['-C', repoDir, 'rev-parse', 'HEAD'], { timeoutMs: 10000 })).stdout.trim();

const recallSetK = (got: Set<string>, gt: Set<string>): number => {
  if (gt.size === 0) return 0;
  let hit = 0;
  for (const g of gt) if (got.has(g)) hit++;
  return hit / gt.size;
};

interface Row {
  seed: string;
  gt: number;
  takodeRecall: number;
  grepRecall: number;
  takodeSet: number;
  grepSet: number;
}
const rows: Row[] = [];

for (const item of items) {
  const mustNonTest = item.gold_files.must_include.filter((f) => !isTestPath(f));
  if (mustNonTest.length < 2) continue; // need a seed + at least one call site

  const co = await exec(
    'git',
    ['-C', repoDir, '-c', 'advice.detachedHead=false', 'checkout', '-q', item.base_commit],
    { timeoutMs: 60000 },
  );
  if (co.code !== 0) continue;

  try {
    const ctx = await buildContext(repoDir);
    // seed = changed file with the most exported symbols
    let seed = '';
    let seedExports: string[] = [];
    for (const f of mustNonTest) {
      const exp = (ctx.index.file(f)?.symbols ?? []).filter((s) => s.exported).map((s) => s.name);
      if (exp.length > seedExports.length) {
        seed = f;
        seedExports = exp;
      }
    }
    if (!seed || seedExports.length === 0) continue;

    const gt = new Set(mustNonTest.filter((f) => f !== seed));
    if (gt.size === 0) continue;

    // takode: precise references
    const impactResult = await impactOf(ctx, { file: seed });
    const impacted = new Set(
      impactResult.impactedFiles.filter((f) => !f.isTest && f.precise).map((f) => f.path),
    );

    // grep: word-boundary search of the seed's exported symbol names
    const allRel = ctx.index.allFiles().map((f) => f.path);
    const lex = await lexicalSearch(ctx.root, seedExports, allRel);
    const greped = new Set([...lex.keys()].filter((p) => p !== seed && !isTestPath(p)));

    rows.push({
      seed,
      gt: gt.size,
      takodeRecall: recallSetK(impacted, gt),
      grepRecall: recallSetK(greped, gt),
      takodeSet: impacted.size,
      grepSet: greped.size,
    });
  } catch {
    /* skip unindexable */
  }
}

await exec('git', ['-C', repoDir, 'checkout', '-q', original], { timeoutMs: 60000 });

const report = {
  repo: repoName,
  items: rows.length,
  takodeRecall: mean(rows.map((r) => r.takodeRecall)),
  grepRecall: mean(rows.map((r) => r.grepRecall)),
  takodeSetAvg: mean(rows.map((r) => r.takodeSet)),
  grepSetAvg: mean(rows.map((r) => r.grepSet)),
  rows,
};

if (asJson) {
  process.stdout.write(JSON.stringify(report) + '\n');
} else {
  process.stdout.write(
    `\n${repoName}: ${rows.length} multi-file items\n` +
      `  call-site recall   takode ${report.takodeRecall.toFixed(2)} | grep ${report.grepRecall.toFixed(2)}\n` +
      `  avg result size    takode ${report.takodeSetAvg.toFixed(1)} | grep ${report.grepSetAvg.toFixed(1)} (lower = less noise)\n`,
  );
}
