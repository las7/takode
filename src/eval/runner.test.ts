import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildContext } from '../context/RuntimeContext.js';
import { writeSampleApp, SAMPLE_CASES } from './fixture.js';
import { runEval } from './runner.js';
import type { EvalReport } from './runner.js';

let dir: string;
let report: EvalReport;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'takode-eval-'));
  await writeSampleApp(dir);
  const ctx = await buildContext(dir);
  report = await runEval(ctx, SAMPLE_CASES);
});

afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('prepare_task offline eval (M7b — the make-or-break gate)', () => {
  it('beats the grep baseline on recall@5', () => {
    // This is the published answer to "I could have just used grep".
    expect(report.takode.r5).toBeGreaterThan(report.grep.r5);
  });

  it('achieves high recall and ranks a relevant file at the top', () => {
    expect(report.takode.r5).toBeGreaterThanOrEqual(0.8);
    expect(report.takode.mrr).toBeGreaterThanOrEqual(0.9);
  });
});
