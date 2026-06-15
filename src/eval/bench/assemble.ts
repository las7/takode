import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { BenchItem, Benchmark } from './schema.js';

const TASK = new Set(['feature', 'bugfix', 'refactor', 'test', 'docs']);
const DIFF = new Set(['easy', 'medium', 'hard']);
const SHAPE = new Set(['single-package', 'monorepo']);
const STYLE = new Set(['descriptive', 'literal-token', 'vague']);

const inDir = process.argv[2] ?? '/tmp/takode-bench-items';
const outFile = process.argv[3] ?? path.resolve('src/eval/bench/benchmark.json');

function valid(it: unknown): it is BenchItem {
  if (!it || typeof it !== 'object') return false;
  const o = it as Record<string, unknown>;
  const g = o.gold_files as Record<string, unknown> | undefined;
  return (
    typeof o.repo === 'string' &&
    typeof o.base_commit === 'string' &&
    o.base_commit.length >= 7 &&
    typeof o.source_commit === 'string' &&
    typeof o.prompt === 'string' &&
    o.prompt.length > 8 &&
    !!g &&
    Array.isArray(g.must_include) &&
    (g.must_include as unknown[]).length > 0 &&
    Array.isArray(g.useful_context) &&
    Array.isArray(g.not_expected) &&
    TASK.has(o.task_type as string) &&
    DIFF.has(o.difficulty as string) &&
    SHAPE.has(o.repo_shape as string) &&
    STYLE.has(o.prompt_style as string)
  );
}

/** Anti-leak: a prompt must not contain a gold file path (would trivialize matching). */
function leaks(it: BenchItem): boolean {
  const p = it.prompt.toLowerCase();
  return it.gold_files.must_include.some((f) => p.includes(f.toLowerCase()));
}

const files = (await fs.readdir(inDir)).filter((f) => f.endsWith('.json'));
const items: BenchItem[] = [];
const dropped: string[] = [];
const seen = new Set<string>();

for (const f of files) {
  let arr: unknown;
  try {
    arr = JSON.parse(await fs.readFile(path.join(inDir, f), 'utf8'));
  } catch {
    dropped.push(`${f}: unparseable`);
    continue;
  }
  if (!Array.isArray(arr)) {
    dropped.push(`${f}: not an array`);
    continue;
  }
  for (const it of arr) {
    if (!valid(it)) {
      dropped.push(`${f}: invalid item`);
      continue;
    }
    if (leaks(it)) {
      dropped.push(`${it.repo}/${it.source_commit.slice(0, 8)}: prompt leaks a gold path`);
      continue;
    }
    const key = `${it.repo}:${it.source_commit}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(it);
  }
}

items.sort((a, b) => a.repo.localeCompare(b.repo) || a.source_commit.localeCompare(b.source_commit));
const bench: Benchmark = {
  description:
    'Realistic-prompt benchmark: descriptive agent prompts authored from real commits (blind to takode), ground truth split into must-edit vs useful-context. Anchored to real diffs; prompts contain no file paths.',
  items,
};
await fs.writeFile(outFile, JSON.stringify(bench, null, 2) + '\n');

const byRepo: Record<string, number> = {};
const byStyle: Record<string, number> = {};
const byType: Record<string, number> = {};
for (const it of items) {
  byRepo[it.repo] = (byRepo[it.repo] ?? 0) + 1;
  byStyle[it.prompt_style] = (byStyle[it.prompt_style] ?? 0) + 1;
  byType[it.task_type] = (byType[it.task_type] ?? 0) + 1;
}
process.stdout.write(`assembled ${items.length} items → ${outFile}\n`);
process.stdout.write(`  by repo:  ${JSON.stringify(byRepo)}\n`);
process.stdout.write(`  by style: ${JSON.stringify(byStyle)}\n`);
process.stdout.write(`  by type:  ${JSON.stringify(byType)}\n`);
if (dropped.length) process.stdout.write(`  dropped ${dropped.length}: ${dropped.slice(0, 8).join('; ')}\n`);
