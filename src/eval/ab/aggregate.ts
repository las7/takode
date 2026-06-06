import type { Arm, RunMetrics } from './schema.js';

export interface ArmSummary {
  arm: Arm;
  n: number;
  successRate: number;
  avgValidationLoops: number;
  avgFailedChecks: number;
  avgFilesRead: number;
  avgIrrelevantEdits: number;
  avgMissedCallSites: number;
  avgHumanCorrections: number;
  avgToolCalls: number;
}

export interface ABComparison {
  without: ArmSummary;
  with: ArmSummary;
}

const mean = (xs: number[]): number => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);

function summarize(arm: Arm, runs: RunMetrics[]): ArmSummary {
  const r = runs.filter((x) => x.arm === arm);
  return {
    arm,
    n: r.length,
    successRate: mean(r.map((x) => (x.success ? 1 : 0))),
    avgValidationLoops: mean(r.map((x) => x.validationLoops)),
    avgFailedChecks: mean(r.map((x) => x.failedChecks)),
    avgFilesRead: mean(r.map((x) => x.filesRead)),
    avgIrrelevantEdits: mean(r.map((x) => x.irrelevantEdits)),
    avgMissedCallSites: mean(r.map((x) => x.missedCallSites)),
    avgHumanCorrections: mean(r.map((x) => x.humanCorrections)),
    avgToolCalls: mean(r.map((x) => x.toolCalls)),
  };
}

export function aggregate(runs: RunMetrics[]): ABComparison {
  return { without: summarize('without', runs), with: summarize('with', runs) };
}

/** Percent change of `withVal` relative to `withoutVal` (negative = improvement for "lower is better"). */
export function pctChange(withoutVal: number, withVal: number): number {
  if (withoutVal === 0) return withVal === 0 ? 0 : 1;
  return (withVal - withoutVal) / withoutVal;
}
