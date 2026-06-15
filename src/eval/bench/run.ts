import path from 'node:path';
import { promises as fs } from 'node:fs';
import { exec } from '../../util/exec.js';
import { buildContext } from '../../context/RuntimeContext.js';
import { prepareTask } from '../../features/prepare/index.js';
import { grepRank } from '../grepBaseline.js';
import { precisionAtK, recallAtK, reciprocalRank, mean } from '../metrics.js';
import type { Benchmark, BenchItem } from './schema.js';

interface Row {
  prompt: string;
  source_commit: string;
  task_type: string;
  prompt_style: string;
  repo_shape: string;
  difficulty: string;
  mustN: number;
  takode: { editR5: number; ctxR5: number; p5: number; rr: number; noise: number; confidence: string };
  grep: { editR5: number; ctxR5: number; p5: number; rr: number; noise: number };
}
interface RepoReport {
  repo: string;
  items: number;
  rows: Row[];
}

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function noiseAtK(ranked: string[], notExpected: Set<string>, k: number): number {
  const top = ranked.slice(0, k);
  if (top.length === 0) return 0;
  return top.filter((p) => notExpected.has(p)).length / top.length;
}

const repoDir = path.resolve(process.argv[2] ?? '.');
const benchPath = path.resolve(flag('--bench') ?? 'src/eval/bench/benchmark.json');
const asJson = process.argv.includes('--json');

const bench = JSON.parse(await fs.readFile(benchPath, 'utf8')) as Benchmark;
const repoName = flag('--repo') ?? path.basename(repoDir);
const items: BenchItem[] = bench.items.filter((i) => i.repo === repoName);

const original = (await exec('git', ['-C', repoDir, 'rev-parse', 'HEAD'], { timeoutMs: 10000 })).stdout.trim();
const rows: Row[] = [];

for (const item of items) {
  const co = await exec(
    'git',
    ['-C', repoDir, '-c', 'advice.detachedHead=false', 'checkout', '-q', item.base_commit],
    { timeoutMs: 60000 },
  );
  if (co.code !== 0) continue;

  let ranked: string[] = [];
  let greped: string[] = [];
  let confidence = 'low';
  try {
    const ctx = await buildContext(repoDir);
    const prep = await prepareTask(ctx, item.prompt);
    ranked = prep.files.map((f) => f.path);
    confidence = prep.confidence;
    greped = await grepRank(ctx, item.prompt);
  } catch {
    // unindexable → empty (a miss)
  }

  const must = new Set(item.gold_files.must_include);
  const ctx = new Set([...item.gold_files.must_include, ...item.gold_files.useful_context]);
  const notExp = new Set(item.gold_files.not_expected);
  rows.push({
    prompt: item.prompt,
    source_commit: item.source_commit.slice(0, 8),
    task_type: item.task_type,
    prompt_style: item.prompt_style,
    repo_shape: item.repo_shape,
    difficulty: item.difficulty,
    mustN: must.size,
    takode: {
      editR5: recallAtK(ranked, must, 5),
      ctxR5: recallAtK(ranked, ctx, 5),
      p5: precisionAtK(ranked, must, 5),
      rr: reciprocalRank(ranked, must),
      noise: noiseAtK(ranked, notExp, 5),
      confidence,
    },
    grep: {
      editR5: recallAtK(greped, must, 5),
      ctxR5: recallAtK(greped, ctx, 5),
      p5: precisionAtK(greped, must, 5),
      rr: reciprocalRank(greped, must),
      noise: noiseAtK(greped, notExp, 5),
    },
  });
}

await exec('git', ['-C', repoDir, 'checkout', '-q', original], { timeoutMs: 60000 });

const report: RepoReport = { repo: repoName, items: rows.length, rows };
if (asJson) {
  process.stdout.write(JSON.stringify(report) + '\n');
} else {
  const t = (k: keyof Row['takode']) => mean(rows.map((r) => Number(r.takode[k])));
  const g = (k: keyof Row['grep']) => mean(rows.map((r) => Number(r.grep[k])));
  process.stdout.write(
    `\n${repoName}: ${rows.length} items\n` +
      `  edit-recall@5   takode ${t('editR5').toFixed(2)} | grep ${g('editR5').toFixed(2)}\n` +
      `  context-recall@5 takode ${t('ctxR5').toFixed(2)} | grep ${g('ctxR5').toFixed(2)}\n` +
      `  MRR             takode ${t('rr').toFixed(2)} | grep ${g('rr').toFixed(2)}\n` +
      `  noise@5         takode ${t('noise').toFixed(2)} | grep ${g('noise').toFixed(2)}\n`,
  );
}
