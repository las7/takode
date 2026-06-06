import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildContext } from '../../context/RuntimeContext.js';
import { inspectChange } from './index.js';
import { exec } from '../../util/exec.js';

let dir: string;
const aTs = 'export function add(a: number, b: number): number {\n  return a + b;\n}\n';
// b.ts ships with ONE pre-existing error (E1: `bad` is a string assigned to number).
const bWithE1 = [
  "import { add } from './a';",
  'export const ok = add(1, 2);',
  "export const bad: number = 'oops';",
  '',
].join('\n');

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'takode-inspect-'));
  await fs.writeFile(
    path.join(dir, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        module: 'commonjs',
        moduleResolution: 'node',
        noEmit: true,
        skipLibCheck: true,
      },
      include: ['.'],
    }),
  );
  await fs.writeFile(path.join(dir, 'a.ts'), aTs);
  await fs.writeFile(path.join(dir, 'b.ts'), bWithE1);
  await exec('git', ['init', '-q'], { cwd: dir });
  await exec('git', ['config', 'user.email', 't@takode.dev'], { cwd: dir });
  await exec('git', ['config', 'user.name', 'takode'], { cwd: dir });
  await exec('git', ['add', '-A'], { cwd: dir });
  await exec('git', ['commit', '-q', '-m', 'init'], { cwd: dir });

  // Capture a baseline over the whole program (simulates `takode init`) — E1 included.
  const ctx0 = await buildContext(dir);
  const allDiags = ctx0.ts.getAllDiagnostics().filter((d) => d.severity === 'error');
  expect(allDiags.some((d) => d.code === 2322)).toBe(true); // E1 present
  await ctx0.baseline.save(allDiags);
});

afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('inspect_change + baseline (M4)', () => {
  it('reports only the NEW error, suppressing the pre-existing one', async () => {
    // Add a NEW error E2 (argument mismatch) while keeping E1.
    await fs.writeFile(path.join(dir, 'b.ts'), bWithE1 + "export const worse = add('x', 2);\n");
    const ctx = await buildContext(dir);
    expect(ctx.baseline.exists).toBe(true);

    const r = await inspectChange(ctx);
    expect(r.changedFiles.map((f) => f.path)).toContain('b.ts');
    expect(r.newDiagnosticCount).toBe(1);
    expect(r.newDiagnostics[0]?.code).toBe(2345);
    expect(r.newDiagnostics[0]?.category).toBe('argument');
    expect(r.byCategory.argument).toBe(1);
  });

  it('reports zero new errors when only the pre-existing error remains (dirty tree)', async () => {
    // Revert E2 but keep the tree dirty (extra comment) so b.ts is still "modified".
    await fs.writeFile(path.join(dir, 'b.ts'), bWithE1 + '// reverted E2\n');
    const ctx = await buildContext(dir);

    const r = await inspectChange(ctx);
    expect(r.changedFiles.map((f) => f.path)).toContain('b.ts');
    expect(r.diagnosticsScopeSize).toBeGreaterThanOrEqual(1); // b.ts is type-checked
    expect(r.newDiagnosticCount).toBe(0); // E1 is baselined → suppressed
  });
});
