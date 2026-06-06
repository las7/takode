import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TsService } from './service.js';

let dir: string;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'takode-ts-'));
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
  await fs.writeFile(
    path.join(dir, 'a.ts'),
    'export function add(a: number, b: number): number {\n  return a + b;\n}\n',
  );
  await fs.writeFile(
    path.join(dir, 'b.ts'),
    "import { add } from './a';\nexport const x = add('1', 2);\n",
  );
});

afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('TsService (M2)', () => {
  it('reports a scoped type error with a mapped category, and respects scope', () => {
    const svc = TsService.create(dir);
    expect(svc.available).toBe(true);

    const bDiags = svc.getDiagnostics([path.join(dir, 'b.ts')]);
    const argErr = bDiags.find((d) => d.code === 2345);
    expect(argErr).toBeDefined();
    expect(argErr?.category).toBe('argument');
    expect(argErr?.severity).toBe('error');
    expect(argErr?.line).toBe(2);

    // a.ts is clean — querying it must not surface b.ts's error (scoping works).
    expect(svc.getDiagnostics([path.join(dir, 'a.ts')])).toHaveLength(0);
  });
});
