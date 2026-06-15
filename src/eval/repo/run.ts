import path from 'node:path';
import { exec } from '../../util/exec.js';
import { buildContext } from '../../context/RuntimeContext.js';
import { prepareTask } from '../../features/prepare/index.js';
import { grepRank } from '../grepBaseline.js';
import { precisionAtK, recallAtK, reciprocalRank, mean } from '../metrics.js';
import { casesFromGit, isTestPath } from './cases.js';

interface CaseResult {
  task: string;
  sha: string;
  gt: number;
  takode: { p5: number; r5: number; rr: number; rAll: number; confidence: string };
  grep: { p5: number; r5: number; rr: number; rAll: number };
}

interface RepoReport {
  repo: string;
  cases: number;
  takode: { p5: number; r5: number; mrr: number; rAll: number };
  grep: { p5: number; r5: number; mrr: number; rAll: number };
  rows: CaseResult[];
}

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const repoDir = path.resolve(process.argv[2] ?? '.');
const n = Number(flag('--n') ?? 18);
const asJson = process.argv.includes('--json');

const original = (await exec('git', ['-C', repoDir, 'rev-parse', 'HEAD'], { timeoutMs: 10000 })).stdout.trim();
const cases = await casesFromGit(repoDir, { n });

const rows: CaseResult[] = [];
for (const c of cases) {
  // move the working tree to the PRE-change state
  const co = await exec(
    'git',
    ['-C', repoDir, '-c', 'advice.detachedHead=false', 'checkout', '-q', `${c.sha}^`],
    { timeoutMs: 60000 },
  );
  if (co.code !== 0) continue;

  let ranked: string[] = [];
  let confidence = 'low';
  let greped: string[] = [];
  try {
    const ctx = await buildContext(repoDir);
    const prep = await prepareTask(ctx, c.task);
    ranked = prep.files.map((f) => f.path);
    confidence = prep.confidence;
    greped = await grepRank(ctx, c.task);
  } catch {
    // a case that fails to index is recorded as empty (a miss), not fatal
  }

  const gtMod = new Set(c.modifiedExisting);
  const gtAll = new Set(c.changedSource.filter((p) => !isTestPath(p)));
  rows.push({
    task: c.task,
    sha: c.sha.slice(0, 8),
    gt: c.modifiedExisting.length,
    takode: {
      p5: precisionAtK(ranked, gtMod, 5),
      r5: recallAtK(ranked, gtMod, 5),
      rr: reciprocalRank(ranked, gtMod),
      rAll: recallAtK(ranked, gtAll, 5),
      confidence,
    },
    grep: {
      p5: precisionAtK(greped, gtMod, 5),
      r5: recallAtK(greped, gtMod, 5),
      rr: reciprocalRank(greped, gtMod),
      rAll: recallAtK(greped, gtAll, 5),
    },
  });
}

// restore the repo
await exec('git', ['-C', repoDir, 'checkout', '-q', original], { timeoutMs: 60000 });

const report: RepoReport = {
  repo: path.basename(repoDir),
  cases: rows.length,
  takode: {
    p5: mean(rows.map((r) => r.takode.p5)),
    r5: mean(rows.map((r) => r.takode.r5)),
    mrr: mean(rows.map((r) => r.takode.rr)),
    rAll: mean(rows.map((r) => r.takode.rAll)),
  },
  grep: {
    p5: mean(rows.map((r) => r.grep.p5)),
    r5: mean(rows.map((r) => r.grep.r5)),
    mrr: mean(rows.map((r) => r.grep.rr)),
    rAll: mean(rows.map((r) => r.grep.rAll)),
  },
  rows,
};

if (asJson) {
  process.stdout.write(JSON.stringify(report) + '\n');
} else {
  process.stdout.write('\n' + formatRepoReport(report) + '\n');
}

function formatRepoReport(r: RepoReport): string {
  const lines: string[] = [];
  lines.push(`takode prepare_task — repo replay: ${r.repo}  (${r.cases} cases)`);
  lines.push('');
  lines.push('  recall@5  takode | grep   task');
  for (const row of r.rows.slice(0, 24)) {
    lines.push(
      `   ${pc(row.takode.r5)} | ${pc(row.grep.r5)}  ${row.task.slice(0, 64)}`,
    );
  }
  lines.push('');
  lines.push('  metric        takode   grep   delta');
  lines.push(metric('precision@5', r.takode.p5, r.grep.p5));
  lines.push(metric('recall@5', r.takode.r5, r.grep.r5));
  lines.push(metric('MRR', r.takode.mrr, r.grep.mrr));
  return lines.join('\n') + '\n';
}
function pc(x: number): string {
  return `${Math.round(x * 100)}%`.padStart(4);
}
function metric(label: string, t: number, g: number): string {
  const d = t - g;
  return `  ${label.padEnd(12)}  ${t.toFixed(2)}   ${g.toFixed(2)}  ${d >= 0 ? '+' : ''}${d.toFixed(2)}`;
}
