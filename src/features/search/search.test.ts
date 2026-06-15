import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildContext } from '../../context/RuntimeContext.js';
import { search } from './index.js';

let dir: string;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'takode-search-'));
  await fs.mkdir(path.join(dir, 'src'));
  await fs.writeFile(
    path.join(dir, 'src/a.ts'),
    'export function alpha() {\n  const flagMarker = 1;\n  return flagMarker;\n}\nexport function beta() {\n  return 2;\n}\n',
  );
  await fs.writeFile(
    path.join(dir, 'src/a.test.ts'),
    "import { alpha } from './a';\nexport const t = alpha(); // flagMarker in a test\n",
  );
});

afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('search (grep + structure)', () => {
  it('annotates each hit with its enclosing symbol and file role', async () => {
    const ctx = await buildContext(dir);
    const r = await search(ctx, { query: 'flagMarker' });
    expect(r.totalMatches).toBeGreaterThan(0);

    const srcFile = r.files.find((f) => f.path === 'src/a.ts');
    expect(srcFile).toBeDefined();
    // the match inside alpha() is attributed to alpha (grep can't tell you this)
    expect(srcFile?.matches.some((m) => m.symbol === 'alpha')).toBe(true);

    // source ranks before tests; the test file is flagged as a test
    const testFile = r.files.find((f) => f.path === 'src/a.test.ts');
    expect(testFile?.isTest).toBe(true);
    expect(r.files[0]?.isTest).toBe(false);
  });
});
