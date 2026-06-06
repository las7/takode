import path from 'node:path';
import { promises as fs } from 'node:fs';
import { exec } from '../../util/exec.js';
import { buildContext } from '../../context/RuntimeContext.js';
import { recall } from '../../features/recall/index.js';
import { prepareTask } from '../../features/prepare/index.js';
import { lexicalSearch } from '../../util/rg.js';
import { recallAtK, mean } from '../metrics.js';
import { isTestPath } from '../repo/cases.js';
import type { Benchmark, BenchItem } from '../bench/schema.js';

/**
 * Does the repo's MEMORY (recall) predict the files a change touches — vs prepare_task
 * (structural) and grep? recall(task).suggestedFiles / prepareTask().files / grep
 * scored (recall@8) against the commit's modified-existing files (must_include).
 *
 * CAVEAT: this file-recall metric UNDER-states recall's value. recall predicts the
 * precedent / area (e.g. a sibling adapter's files), not this task's exact new paths,
 * so its real value (handing the agent an exemplar to mirror so it doesn't forget the
 * pattern's boilerplate) needs an agent-completeness A/B, not file recall. Treat low
 * numbers here as "precedent ≠ exact files", not "recall is weak".
 */
function flag(n: string): string | undefined {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const repoDir = path.resolve(process.argv[2] ?? '.');
const benchPath = path.resolve(flag('--bench') ?? 'src/eval/bench/benchmark.json');
const repoName = flag('--repo') ?? path.basename(repoDir);

const bench = JSON.parse(await fs.readFile(benchPath, 'utf8')) as Benchmark;
const items: BenchItem[] = bench.items.filter((i) => i.repo === repoName);
const original = (await exec('git', ['-C', repoDir, 'rev-parse', 'HEAD'], { timeoutMs: 10000 })).stdout.trim();

const STOP = new Set(['add', 'create', 'fix', 'the', 'and', 'for', 'with', 'into', 'a', 'an', 'to', 'of', 'in', 'on', 'support', 'make', 'new']);
const rows: { recall: number; prepare: number; grep: number }[] = [];

for (const item of items) {
  const co = await exec('git', ['-C', repoDir, '-c', 'advice.detachedHead=false', 'checkout', '-q', item.base_commit], { timeoutMs: 60000 });
  if (co.code !== 0) continue;
  try {
    const ctx = await buildContext(repoDir);
    const gt = new Set(item.gold_files.must_include.filter((f) => !isTestPath(f)));
    if (gt.size === 0) continue;

    const recallFiles = (await recall(ctx, item.prompt)).suggestedFiles.map((s) => s.path);
    const prepFiles = (await prepareTask(ctx, item.prompt)).files.map((f) => f.path);
    const words = [...new Set(item.prompt.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w)))];
    const grepHits = await lexicalSearch(ctx.root, words, ctx.index.allFiles().map((f) => f.path));
    const grepFiles = [...grepHits.keys()];

    rows.push({
      recall: recallAtK(recallFiles, gt, 8),
      prepare: recallAtK(prepFiles, gt, 8),
      grep: recallAtK(grepFiles, gt, 8),
    });
  } catch {
    /* skip */
  }
}
await exec('git', ['-C', repoDir, 'checkout', '-q', original], { timeoutMs: 60000 });

process.stdout.write(
  `\n${repoName}: ${rows.length} items — recall@8 vs must_include\n` +
    `  recall(memory) ${mean(rows.map((r) => r.recall)).toFixed(2)} | prepare_task ${mean(rows.map((r) => r.prepare)).toFixed(2)} | grep ${mean(rows.map((r) => r.grep)).toFixed(2)}\n`,
);
