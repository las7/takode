import path from 'node:path';
import { promises as fs } from 'node:fs';
import { exec } from '../../util/exec.js';
import { buildContext } from '../../context/RuntimeContext.js';
import { buildQueryModel } from '../../features/prepare/query.js';
import { rankFiles, type RankScope } from '../../features/prepare/rank.js';
import { inferTargetPackage } from '../../features/prepare/workspaceScope.js';
import { packageOf } from '../../repo/workspace.js';
import { lexicalSearch } from '../../util/rg.js';
import { recallAtK, reciprocalRank, mean } from '../metrics.js';
import { DEFAULT_RANK_CONFIG, type RankConfig } from '../../features/prepare/weights.js';
import type { Benchmark, BenchItem } from './schema.js';

const D = DEFAULT_RANK_CONFIG;

/** One ablation per lever: `full` minus each, plus a lexical-only (grep-like) point. */
const ABLATIONS: { name: string; config: RankConfig }[] = [
  { name: 'full', config: D },
  { name: '-symbol', config: { ...D, wSym: 0 } },
  { name: '-path', config: { ...D, wPath: 0 } },
  { name: '-lexical', config: { ...D, wLex: 0 } },
  { name: '-importExp', config: { ...D, wImportExp: 0 } },
  { name: '-agreement', config: { ...D, wAgreement: 0 } },
  { name: '-exactBonus', config: { ...D, exactBonus: 0 } },
  { name: '-pkgBoost', config: { ...D, pkgBoost: 0 } },
  { name: '-hubPenalty', config: { ...D, hubPenalty: 0 } },
  { name: '-barrelPenalty', config: { ...D, barrelPenalty: 0 } },
  { name: '-lexCap', config: { ...D, lexCapEnabled: false } },
  { name: '-gapCut', config: { ...D, gapCut: 0 } },
  { name: 'lexical-only', config: { ...D, wSym: 0, wPath: 0, wImportExp: 0, wAgreement: 0, exactBonus: 0, pkgBoost: 0 } },
];

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const repoDir = path.resolve(process.argv[2] ?? '.');
const benchPath = path.resolve(flag('--bench') ?? 'src/eval/bench/benchmark.json');
const repoName = flag('--repo') ?? path.basename(repoDir);

const bench = JSON.parse(await fs.readFile(benchPath, 'utf8')) as Benchmark;
const items: BenchItem[] = bench.items.filter((i) => i.repo === repoName);
const original = (await exec('git', ['-C', repoDir, 'rev-parse', 'HEAD'], { timeoutMs: 10000 })).stdout.trim();

// per ablation: arrays of per-item editR5 / rr
const acc = new Map<string, { editR5: number[]; rr: number[] }>();
for (const a of ABLATIONS) acc.set(a.name, { editR5: [], rr: [] });

for (const item of items) {
  const co = await exec(
    'git',
    ['-C', repoDir, '-c', 'advice.detachedHead=false', 'checkout', '-q', item.base_commit],
    { timeoutMs: 60000 },
  );
  if (co.code !== 0) continue;

  let ctxBundle: { rank: (cfg: RankConfig) => string[] } | null = null;
  try {
    const ctx = await buildContext(repoDir);
    const query = buildQueryModel(item.prompt, ctx.index);
    const allRel = ctx.index.allFiles().map((f) => f.path);
    const lexHits = await lexicalSearch(ctx.root, query.entityTerms, allRel);
    const words = item.prompt.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
    const target = inferTargetPackage(ctx.workspace.packages, words);
    const scope: RankScope | undefined = target
      ? {
          targetDir: target.pkg.dir,
          confidence: target.confidence,
          packageDir: (p: string) => packageOf(ctx.workspace.packages, p)?.dir,
        }
      : undefined;
    ctxBundle = {
      rank: (cfg) => rankFiles(ctx.index, query, lexHits, scope, cfg).files.map((f) => f.path),
    };
  } catch {
    ctxBundle = null;
  }

  const must = new Set(item.gold_files.must_include);
  for (const a of ABLATIONS) {
    const ranked = ctxBundle ? ctxBundle.rank(a.config) : [];
    const slot = acc.get(a.name);
    if (!slot) continue;
    slot.editR5.push(recallAtK(ranked, must, 5));
    slot.rr.push(reciprocalRank(ranked, must));
  }
}

await exec('git', ['-C', repoDir, 'checkout', '-q', original], { timeoutMs: 60000 });

const configs: Record<string, { editR5: number; mrr: number }> = {};
for (const [name, v] of acc) configs[name] = { editR5: mean(v.editR5), mrr: mean(v.rr) };
process.stdout.write(JSON.stringify({ repo: repoName, items: items.length, configs }) + '\n');
