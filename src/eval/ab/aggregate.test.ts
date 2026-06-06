import { describe, it, expect } from 'vitest';
import { aggregate, pctChange } from './aggregate.js';
import type { RunMetrics } from './schema.js';

const runs: RunMetrics[] = [
  { taskId: 'a', agent: 'x', arm: 'without', success: false, validationLoops: 4, failedChecks: 3, filesRead: 20, irrelevantEdits: 2, missedCallSites: 2, humanCorrections: 3, toolCalls: 36 },
  { taskId: 'a', agent: 'x', arm: 'with', success: true, validationLoops: 1, failedChecks: 0, filesRead: 10, irrelevantEdits: 0, missedCallSites: 0, humanCorrections: 0, toolCalls: 18 },
  { taskId: 'b', agent: 'x', arm: 'without', success: true, validationLoops: 2, failedChecks: 1, filesRead: 16, irrelevantEdits: 1, missedCallSites: 1, humanCorrections: 1, toolCalls: 24 },
  { taskId: 'b', agent: 'x', arm: 'with', success: true, validationLoops: 1, failedChecks: 0, filesRead: 8, irrelevantEdits: 0, missedCallSites: 0, humanCorrections: 0, toolCalls: 14 },
];

describe('A/B aggregation (M8)', () => {
  it('summarizes each arm and shows takode improving the drag metrics', () => {
    const c = aggregate(runs);
    expect(c.without.n).toBe(2);
    expect(c.with.n).toBe(2);
    expect(c.with.successRate).toBeGreaterThan(c.without.successRate);
    expect(c.with.avgValidationLoops).toBeLessThan(c.without.avgValidationLoops);
    expect(c.with.avgFilesRead).toBeLessThan(c.without.avgFilesRead);
  });

  it('pctChange is negative for an improvement on a lower-is-better metric', () => {
    expect(pctChange(20, 10)).toBeCloseTo(-0.5);
    expect(pctChange(0, 0)).toBe(0);
  });
});
