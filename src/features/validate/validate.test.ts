import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildContext } from '../../context/RuntimeContext.js';
import { validateChange } from './index.js';
import { exec } from '../../util/exec.js';

let dir: string;
const mathTs = 'export function add(a: number, b: number): number {\n  return a + b;\n}\n';

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'takode-validate-'));
  await fs.mkdir(path.join(dir, 'src'));
  await fs.writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify({
      name: 'fixture',
      scripts: { typecheck: 'tsc --noEmit', test: 'vitest run', lint: 'eslint .' },
    }),
  );
  await fs.writeFile(
    path.join(dir, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: { strict: true, module: 'commonjs', moduleResolution: 'node', noEmit: true, skipLibCheck: true },
      include: ['src'],
    }),
  );
  await fs.writeFile(path.join(dir, 'src/math.ts'), mathTs);
  await fs.writeFile(path.join(dir, 'src/math.test.ts'), "import { add } from './math';\nexport const t = add(1, 2);\n");
  await fs.writeFile(path.join(dir, 'src/consumer.ts'), "import { add } from './math';\nexport const c = add(3, 4);\n");
  await exec('git', ['init', '-q'], { cwd: dir });
  await exec('git', ['config', 'user.email', 't@takode.dev'], { cwd: dir });
  await exec('git', ['config', 'user.name', 'takode'], { cwd: dir });
  await exec('git', ['add', '-A'], { cwd: dir });
  await exec('git', ['commit', '-q', '-m', 'init'], { cwd: dir });
});

afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('validate_change (M5)', () => {
  it('recommends typecheck + the scoped covering test when an exported symbol changes', async () => {
    await fs.writeFile(path.join(dir, 'src/math.ts'), mathTs.replace('return a + b;', 'return a + b + 0;'));
    const ctx = await buildContext(dir);
    const r = await validateChange(ctx);

    const commands = r.recommendations.map((x) => x.command);
    expect(commands.some((c) => c.includes('typecheck') || c.includes('tsc'))).toBe(true);
    const scopedTest = r.recommendations.find((x) => x.scope === 'scoped' && x.command.includes('math.test.ts'));
    expect(scopedTest).toBeDefined();
    expect(scopedTest?.command).toContain('src/math.test.ts');
  });

  it('recommends just the changed test when only a test file changes', async () => {
    // revert math.ts, change only the test file
    await fs.writeFile(path.join(dir, 'src/math.ts'), mathTs);
    await fs.writeFile(path.join(dir, 'src/math.test.ts'), "import { add } from './math';\nexport const t = add(1, 2); // tweak\n");
    const ctx = await buildContext(dir);
    const r = await validateChange(ctx);

    const scopedTest = r.recommendations.find((x) => x.scope === 'scoped' && x.command.includes('math.test.ts'));
    expect(scopedTest).toBeDefined();
    expect(scopedTest?.reason.toLowerCase()).toContain('only test');
  });
});
