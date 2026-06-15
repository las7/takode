import type { RuntimeContext } from '../context/RuntimeContext.js';
import { prepareTask } from '../features/prepare/index.js';
import { grepRank } from './grepBaseline.js';
import { precisionAtK, recallAtK, reciprocalRank, mean } from './metrics.js';
import type { EvalCase } from './fixture.js';

export interface MetricSet {
  p5: number;
  r5: number;
  rr: number;
}
export interface EvalRow {
  task: string;
  takode: MetricSet;
  grep: MetricSet;
}
export interface Aggregate {
  p5: number;
  r5: number;
  mrr: number;
}
export interface EvalReport {
  rows: EvalRow[];
  takode: Aggregate;
  grep: Aggregate;
}

const K = 5;

export async function runEval(ctx: RuntimeContext, cases: EvalCase[]): Promise<EvalReport> {
  const rows: EvalRow[] = [];
  for (const c of cases) {
    const gt = new Set(c.changed);
    const takodeRanked = (await prepareTask(ctx, c.task)).files.map((f) => f.path);
    const grepRanked = await grepRank(ctx, c.task);
    rows.push({
      task: c.task,
      takode: {
        p5: precisionAtK(takodeRanked, gt, K),
        r5: recallAtK(takodeRanked, gt, K),
        rr: reciprocalRank(takodeRanked, gt),
      },
      grep: {
        p5: precisionAtK(grepRanked, gt, K),
        r5: recallAtK(grepRanked, gt, K),
        rr: reciprocalRank(grepRanked, gt),
      },
    });
  }
  return {
    rows,
    takode: aggregate(rows.map((r) => r.takode)),
    grep: aggregate(rows.map((r) => r.grep)),
  };
}

function aggregate(ms: MetricSet[]): Aggregate {
  return {
    p5: mean(ms.map((m) => m.p5)),
    r5: mean(ms.map((m) => m.r5)),
    mrr: mean(ms.map((m) => m.rr)),
  };
}

export function formatReport(report: EvalReport): string {
  const lines: string[] = [];
  lines.push('takode prepare_task — offline eval (Phase A: patch-replay vs grep baseline)\n');
  lines.push('per-case recall@5  (takode | grep):');
  for (const r of report.rows) {
    lines.push(
      `  ${pct(r.takode.r5)} | ${pct(r.grep.r5)}   ${r.task}`,
    );
  }
  lines.push('');
  lines.push('aggregate            takode    grep    delta');
  lines.push(row('precision@5', report.takode.p5, report.grep.p5));
  lines.push(row('recall@5', report.takode.r5, report.grep.r5));
  lines.push(row('MRR', report.takode.mrr, report.grep.mrr));
  return lines.join('\n') + '\n';
}

function pct(x: number): string {
  return `${Math.round(x * 100)}%`.padStart(4);
}
function row(label: string, takode: number, grep: number): string {
  const d = takode - grep;
  const sign = d >= 0 ? '+' : '';
  return `  ${label.padEnd(16)} ${takode.toFixed(2)}    ${grep.toFixed(2)}   ${sign}${d.toFixed(2)}`;
}
