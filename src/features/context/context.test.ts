import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildContext } from '../../context/RuntimeContext.js';
import { repoContext } from './index.js';

let dir: string;

async function write(rel: string, content: string): Promise<void> {
  const abs = path.join(dir, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, content);
}

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'takode-ctx-'));
  await write(
    'package.json',
    JSON.stringify({ name: 'fixture', scripts: { typecheck: 'tsc --noEmit', test: 'vitest run', lint: 'eslint .', ci: 'vitest' } }),
  );
  await write('src/components/Button.tsx', 'export function Button() {\n  return null;\n}\n');
  await write('src/routes/home.tsx', 'export function Home() {\n  return null;\n}\n');
});

afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('repo_context (team-authoritative layer)', () => {
  it('derives commands + placement when no config is committed', async () => {
    const ctx = await buildContext(dir);
    const r = await repoContext(ctx);
    expect(r.source).toBe('derived');
    expect(r.commands.typecheck).toContain('typecheck');
    expect(r.placement.find((p) => p.role === 'components')?.dir).toBe('src/components');
    expect(r.notes.join(' ')).toMatch(/takode\.config/);
  });

  it('prefers committed team-authoritative overrides', async () => {
    await write(
      'takode.config.json',
      JSON.stringify({ authoritativeCommands: { test: 'ci' }, importantFiles: ['src/routes/home.tsx'] }),
    );
    const ctx = await buildContext(dir);
    const r = await repoContext(ctx);
    expect(r.source).not.toBe('derived'); // config now in play
    expect(r.commands.test).toContain('ci'); // the team's canonical test command, not the default
    expect(r.importantFiles.some((f) => f.path === 'src/routes/home.tsx' && /team-flagged/.test(f.why))).toBe(true);
  });
});
