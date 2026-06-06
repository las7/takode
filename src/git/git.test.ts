import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GitService } from './git.js';
import { analyzeTsFile } from '../providers/typescript/structural.js';
import { affectedSymbols } from '../repo/affected.js';
import { exec } from '../util/exec.js';

let dir: string;
const v1 = [
  'export function alpha(a: number): number {',
  '  return a + 1;',
  '}',
  '',
  'export function beta(b: number): number {',
  '  return b + 2;',
  '}',
  '',
].join('\n');

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'takode-git-'));
  await exec('git', ['init', '-q'], { cwd: dir });
  await exec('git', ['config', 'user.email', 't@takode.dev'], { cwd: dir });
  await exec('git', ['config', 'user.name', 'takode'], { cwd: dir });
  await fs.writeFile(path.join(dir, 'src.ts'), v1);
  await exec('git', ['add', '-A'], { cwd: dir });
  await exec('git', ['commit', '-q', '-m', 'init'], { cwd: dir });
  // Edit only beta's body.
  await fs.writeFile(path.join(dir, 'src.ts'), v1.replace('return b + 2;', 'return b + 42;'));
});

afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('GitService (M3)', () => {
  it('detects the changed file', async () => {
    const git = new GitService(dir);
    expect(await git.isRepo()).toBe(true);
    expect(await git.changedFiles()).toEqual([{ path: 'src.ts', status: 'modified' }]);
  });

  it('maps changed ranges to the affected symbol only', async () => {
    const git = new GitService(dir);
    const ranges = await git.changedLineRanges('src.ts');
    expect(ranges.length).toBeGreaterThan(0);
    const source = await fs.readFile(path.join(dir, 'src.ts'), 'utf8');
    const { symbols } = analyzeTsFile('src.ts', source);
    const names = affectedSymbols(symbols, ranges).map((s) => s.name);
    expect(names).toContain('beta');
    expect(names).not.toContain('alpha');
  });
});
