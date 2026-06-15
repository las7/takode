import path from 'node:path';
import { promises as fs } from 'node:fs';
import { exec } from '../../util/exec.js';
import { buildContext } from '../../context/RuntimeContext.js';
import { prepareTask } from '../../features/prepare/index.js';
import { buildQueryModel, splitIdentifier } from '../../features/prepare/query.js';
import { lexicalSearch } from '../../util/rg.js';
import { splitPath } from '../../util/paths.js';
import type { Benchmark } from './schema.js';

/**
 * For each ground-truth file of each item, classify WHY takode did or didn't find
 * it: was it a candidate (matched some signal) that got buried, or did it match
 * nothing (candidate-generation failure)? Distinguishes "rank better" from "retrieve
 * at all". Usage: bench:diagnose <repoDir> --repo <name> [--misses]
 */
const repoDir = path.resolve(process.argv[2] ?? '.');
function flag(n: string): string | undefined {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const repoName = flag('--repo') ?? path.basename(repoDir);
const missesOnly = process.argv.includes('--misses');
const print = (s: string): void => void process.stdout.write(s + '\n');

const benchPath = flag('--bench') ?? 'src/eval/bench/benchmark.json';
const bench = JSON.parse(await fs.readFile(benchPath, 'utf8')) as Benchmark;
const items = bench.items.filter((i) => i.repo === repoName);
const original = (await exec('git', ['-C', repoDir, 'rev-parse', 'HEAD'])).stdout.trim();

for (const item of items) {
  await exec('git', ['-C', repoDir, '-c', 'advice.detachedHead=false', 'checkout', '-q', item.base_commit], {
    timeoutMs: 60000,
  });
  const ctx = await buildContext(repoDir);
  const query = buildQueryModel(item.prompt, ctx.index);
  const grounded = new Set(query.groundedTerms);
  const lex = await lexicalSearch(ctx.root, query.entityTerms, ctx.index.allFiles().map((f) => f.path));
  const prep = await prepareTask(ctx, item.prompt);
  const top = prep.files.map((f) => f.path);

  const hitAll = item.gold_files.must_include.every((g) => top.includes(g));
  if (missesOnly && hitAll) continue;

  print(`\n[${repoName}] ${item.prompt.slice(0, 70)}`);
  print(`  target_pkg=${prep.workspace.target_package ?? 'none'} (${prep.workspace.package_confidence})`);
  print(`  grounded=[${[...grounded].slice(0, 8).join(', ')}]`);
  print(`  returned top: ${top.slice(0, 5).join(', ') || '(none)'}`);
  for (const g of item.gold_files.must_include) {
    const f = ctx.index.file(g);
    const pathTok = new Set(splitPath(g).flatMap(splitIdentifier));
    const pathHit = [...grounded].some((t) => pathTok.has(t));
    const symHit = !!f?.symbols.some((s) => {
      const st = splitIdentifier(s.name);
      return [...grounded].some((t) => st.includes(t));
    });
    const lexHit = lex.has(g);
    const indexed = !!f;
    const candidate = pathHit || symHit || lexHit;
    const verdict = !indexed
      ? 'NOT-INDEXED'
      : top.includes(g)
        ? 'in-top5'
        : candidate
          ? 'buried (ranking)'
          : 'no-match (candidate-gen)';
    print(`    ${g}  [${verdict}]  sym=${symHit?1:0} path=${pathHit?1:0} lex=${lexHit?1:0}`);
  }
}

await exec('git', ['-C', repoDir, 'checkout', '-q', original], { timeoutMs: 60000 });
