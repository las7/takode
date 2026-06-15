import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildContext } from '../../context/RuntimeContext.js';
import { impactOf } from './index.js';

let dir: string;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'takode-impact-'));
  await fs.writeFile(
    path.join(dir, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: { strict: true, module: 'commonjs', moduleResolution: 'node', noEmit: true, skipLibCheck: true },
      include: ['.'],
    }),
  );
  await fs.writeFile(path.join(dir, 'a.ts'), 'export function addOne(x: number): number {\n  return x + 1;\n}\n');
  await fs.writeFile(path.join(dir, 'b.ts'), "import { addOne } from './a';\nexport const y = addOne(1);\n");
  await fs.writeFile(path.join(dir, 'c.ts'), 'export const unrelated = 42;\n');
});

afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('impact_of (precise call sites)', () => {
  it('finds the call site of a changed file (precise) and excludes unrelated files', async () => {
    const ctx = await buildContext(dir);
    const byFile = await impactOf(ctx, { file: 'a.ts' });
    const b = byFile.impactedFiles.find((f) => f.path === 'b.ts');
    expect(b).toBeDefined();
    expect(b?.precise).toBe(true); // found via real references, not just text
    expect(b?.viaSymbols).toContain('addOne');
    expect(byFile.impactedFiles.map((f) => f.path)).not.toContain('c.ts');
  });

  it('traces a single symbol to its callers', async () => {
    const ctx = await buildContext(dir);
    const bySym = await impactOf(ctx, { symbol: 'addOne' });
    expect(bySym.target?.file).toBe('a.ts');
    expect(bySym.impactedFiles.map((f) => f.path)).toContain('b.ts');
  });
});
