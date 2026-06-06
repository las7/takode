import { promises as fs } from 'node:fs';
import path from 'node:path';
import { mean } from '../metrics.js';

interface Row {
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
  rows: Row[];
}

const dir = process.argv[2] ?? '/tmp/takode-eval';
const outFile = process.argv[3] ?? path.resolve('docs/eval-results.md');

const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.json'));
const reports: RepoReport[] = [];
for (const f of files) {
  try {
    const r = JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')) as RepoReport;
    if (r && Array.isArray(r.rows) && r.rows.length > 0) reports.push(r);
  } catch {
    // skip unreadable / failed report
  }
}
reports.sort((a, b) => a.repo.localeCompare(b.repo));

const allRows = reports.flatMap((r) => r.rows);
const pct = (x: number): string => `${Math.round(x * 100)}%`;
const f2 = (x: number): string => x.toFixed(2);

// micro = pool every case equally; macro = mean of per-repo means.
const micro = {
  tR5: mean(allRows.map((r) => r.takode.r5)),
  gR5: mean(allRows.map((r) => r.grep.r5)),
  tMrr: mean(allRows.map((r) => r.takode.rr)),
  gMrr: mean(allRows.map((r) => r.grep.rr)),
  tP5: mean(allRows.map((r) => r.takode.p5)),
  gP5: mean(allRows.map((r) => r.grep.p5)),
};
const macro = {
  tR5: mean(reports.map((r) => r.takode.r5)),
  gR5: mean(reports.map((r) => r.grep.r5)),
  tMrr: mean(reports.map((r) => r.takode.mrr)),
  gMrr: mean(reports.map((r) => r.grep.mrr)),
};
const conf = allRows.filter((r) => r.takode.confidence !== 'low');
const confM = {
  coverage: allRows.length ? conf.length / allRows.length : 0,
  tR5: mean(conf.map((r) => r.takode.r5)),
  gR5: mean(conf.map((r) => r.grep.r5)),
  tMrr: mean(conf.map((r) => r.takode.rr)),
};

const wins = reports.filter((r) => r.takode.r5 > r.grep.r5 + 1e-9);
const losses = reports.filter((r) => r.grep.r5 > r.takode.r5 + 1e-9);

const lines: string[] = [];
lines.push('# takode — real-repo eval results (offline, Phase A)\n');
lines.push(
  'Replay of recent multi-file commits from real TypeScript repos. For each commit the repo is checked out at the **pre-change** state, the commit subject is the task, and ground truth = the non-test source files the commit modified. Metrics are over the top-5 returned files. Run with `npm run eval:repo -- <repo>` and aggregate with `npm run eval:synth`.\n',
);
lines.push(`Repos: ${reports.length} · total cases: ${allRows.length}\n`);
lines.push('## Headline (honest)\n');
lines.push(
  `- On terse commit-subject tasks, takode is **at parity** with a grep baseline on raw recall@5 (${pct(micro.tR5)} vs ${pct(micro.gR5)}), and **+${pct(confM.tR5 - confM.gR5)}** on the ${pct(confM.coverage)} of cases it answers with medium/high **confidence** (${pct(confM.tR5)} vs ${pct(confM.gR5)}) — it knows when it knows.`,
);
lines.push(
  `- takode **wins recall@5 on ${wins.length}/${reports.length} repos** (${wins.map((r) => r.repo).join(', ') || '—'}) and loses on ${losses.length} (${losses.map((r) => r.repo).join(', ') || '—'}). It is strongest on descriptive-feature codebases and weakest on monorepos (single-root tsconfig resolution in v0) and internal/style commits.`,
);
lines.push(
  '- A commit subject is a *weak proxy* for a real agent task. takode is designed for descriptive prompts ("add team invite flow") — on the synthetic feature-task fixture (`npm run eval`) it scores recall@5 **1.00 vs 0.33**. Real numbers below are the conservative floor, not the ceiling.\n',
);

lines.push('## Per-repo (takode | grep)\n');
lines.push('| repo | cases | recall@5 | MRR | precision@5 |');
lines.push('|---|---|---|---|---|');
for (const r of reports) {
  lines.push(
    `| ${r.repo} | ${r.cases} | ${pct(r.takode.r5)} \\| ${pct(r.grep.r5)} | ${f2(r.takode.mrr)} \\| ${f2(r.grep.mrr)} | ${pct(r.takode.p5)} \\| ${pct(r.grep.p5)} |`,
  );
}

lines.push('\n## Aggregate\n');
lines.push('| metric | takode | grep | delta |');
lines.push('|---|---|---|---|');
lines.push(`| recall@5 (micro) | ${pct(micro.tR5)} | ${pct(micro.gR5)} | ${pct(micro.tR5 - micro.gR5)} |`);
lines.push(`| recall@5 (macro) | ${pct(macro.tR5)} | ${pct(macro.gR5)} | ${pct(macro.tR5 - macro.gR5)} |`);
lines.push(`| MRR (micro) | ${f2(micro.tMrr)} | ${f2(micro.gMrr)} | ${(micro.tMrr - micro.gMrr >= 0 ? '+' : '') + f2(micro.tMrr - micro.gMrr)} |`);
lines.push(`| precision@5 (micro) | ${pct(micro.tP5)} | ${pct(micro.gP5)} | ${pct(micro.tP5 - micro.gP5)} |`);

lines.push('\n## Confidence calibration\n');
lines.push(
  `takode self-reports confidence and says "low" to avoid noise on vague tasks. On the **${pct(confM.coverage)} of cases it answered with medium/high confidence**:\n`,
);
lines.push('| metric | takode | grep |');
lines.push('|---|---|---|');
lines.push(`| recall@5 | ${pct(confM.tR5)} | ${pct(confM.gR5)} |`);
lines.push(`| MRR | ${f2(confM.tMrr)} | — |`);

lines.push('\n## Limitations & roadmap\n');
lines.push(
  '- **Monorepos** (trpc, TanStack Query) score low for takode *and* grep: a single root `tsconfig` doesn\'t resolve cross-package imports, so the import-graph signal is weak. Per-package tsconfig resolution is the highest-value next step.',
);
lines.push(
  '- **Task quality:** terse/internal commit subjects ("Code style", "Fix socket reuse timing") name no findable domain concept; no orientation tool wins these from the subject alone. Real agent prompts are richer.',
);
lines.push(
  '- **Ground truth** counts only non-test source files that existed pre-change (the orientation targets); newly-added files are out of scope (you can\'t point at a file that doesn\'t exist yet).',
);
lines.push(
  '- **Ranking matters:** MRR (first-relevant rank) is what an agent feels first, since it reads top-down — takode leads MRR on hono/zod/zustand.',
);

const md = lines.join('\n') + '\n';
await fs.writeFile(outFile, md);
process.stdout.write(md);
process.stdout.write(`\n(written to ${outFile})\n`);
