import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildContext } from '../context/RuntimeContext.js';
import { writeSampleApp, SAMPLE_CASES } from './fixture.js';
import { runEval, formatReport } from './runner.js';

/**
 * `npm run eval` — generate the sample app, run prepare_task vs the grep baseline
 * over the labeled cases, and print precision/recall@5 + MRR with the delta.
 * Exits non-zero if takode fails to beat grep on recall (the make-or-break gate).
 */
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'takode-eval-'));
try {
  await writeSampleApp(dir);
  const ctx = await buildContext(dir);
  const report = await runEval(ctx, SAMPLE_CASES);
  process.stdout.write('\n' + formatReport(report) + '\n');
  if (report.takode.r5 <= report.grep.r5) {
    process.stderr.write('GATE FAILED: takode did not beat grep on recall@5\n');
    process.exitCode = 1;
  }
} finally {
  await fs.rm(dir, { recursive: true, force: true });
}
