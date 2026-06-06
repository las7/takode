import { aggregate, pctChange, type ABComparison } from './aggregate.js';
import type { ABResults } from './schema.js';

interface MetricRow {
  label: string;
  without: number;
  with: number;
  /** true → lower is better (loops/files), false → higher is better (success). */
  lowerBetter: boolean;
  pp?: boolean; // express delta in percentage points (rates)
}

function rows(c: ABComparison): MetricRow[] {
  return [
    { label: 'task success rate', without: c.without.successRate, with: c.with.successRate, lowerBetter: false, pp: true },
    { label: 'avg validation loops', without: c.without.avgValidationLoops, with: c.with.avgValidationLoops, lowerBetter: true },
    { label: 'avg failed checks', without: c.without.avgFailedChecks, with: c.with.avgFailedChecks, lowerBetter: true },
    { label: 'avg files read', without: c.without.avgFilesRead, with: c.with.avgFilesRead, lowerBetter: true },
    { label: 'avg irrelevant edits', without: c.without.avgIrrelevantEdits, with: c.with.avgIrrelevantEdits, lowerBetter: true },
    { label: 'avg missed call sites', without: c.without.avgMissedCallSites, with: c.with.avgMissedCallSites, lowerBetter: true },
    { label: 'avg human corrections', without: c.without.avgHumanCorrections, with: c.with.avgHumanCorrections, lowerBetter: true },
    { label: 'avg tool calls', without: c.without.avgToolCalls, with: c.with.avgToolCalls, lowerBetter: true },
  ];
}

function fmt(v: number, pp: boolean | undefined): string {
  return pp ? `${Math.round(v * 100)}%` : v.toFixed(1);
}

function delta(r: MetricRow): string {
  if (r.pp) {
    const d = Math.round((r.with - r.without) * 100);
    return `${d >= 0 ? '+' : ''}${d}pp`;
  }
  const pc = Math.round(pctChange(r.without, r.with) * 100);
  return `${pc >= 0 ? '+' : ''}${pc}%`;
}

export function formatABReport(results: ABResults): string {
  const c = aggregate(results.runs);
  const agents = [...new Set(results.runs.map((r) => r.agent))].join(', ');
  const lines: string[] = [];
  lines.push('takode — live A/B eval (Phase B)');
  lines.push(`source: ${results.source}`);
  lines.push(`tasks: ${results.tasks.length} | agents: ${agents} | runs: ${results.runs.length}`);
  lines.push('');
  lines.push(`metric                without    with    change`);
  for (const r of rows(c)) {
    lines.push(
      `  ${r.label.padEnd(20)} ${fmt(r.without, r.pp).padStart(6)}  ${fmt(r.with, r.pp).padStart(6)}   ${delta(r)}`,
    );
  }
  return lines.join('\n') + '\n';
}
