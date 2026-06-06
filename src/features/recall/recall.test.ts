import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildContext } from '../../context/RuntimeContext.js';
import { recall } from './index.js';
import { exec } from '../../util/exec.js';

let dir: string;

async function commit(rel: string, content: string, message: string): Promise<void> {
  const abs = path.join(dir, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, content);
  await exec('git', ['add', '-A'], { cwd: dir });
  await exec('git', ['commit', '-q', '-m', message], { cwd: dir });
}

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'takode-recall-'));
  await exec('git', ['init', '-q'], { cwd: dir });
  await exec('git', ['config', 'user.email', 't@takode.dev'], { cwd: dir });
  await exec('git', ['config', 'user.name', 'takode'], { cwd: dir });
  await commit('src/team/invites.ts', 'export const a = 1;\n', 'feat(team): add team invite flow');
  await commit('src/team/members.ts', 'export const b = 2;\n', 'feat(team): add team member roles');
  await commit('src/billing/charges.ts', 'export const c = 3;\n', 'feat(billing): add charge webhook');
  await commit('src/auth/session.ts', 'export const d = 4;\n', 'fix(auth): refresh session token');
});

afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('recall (institutional memory)', () => {
  it('surfaces past changes similar to the task and the files they touched', async () => {
    const ctx = await buildContext(dir);
    const r = await recall(ctx, 'add a new team invitation feature');
    // the team-related commits should rank as the similar changes
    expect(r.similarChanges.length).toBeGreaterThan(0);
    expect(r.similarChanges[0]?.subject.toLowerCase()).toContain('team');
    // and the team files should be the suggested ones, not billing/auth
    const suggested = r.suggestedFiles.map((f) => f.path);
    expect(suggested.some((p) => p.startsWith('src/team/'))).toBe(true);
    expect(suggested).not.toContain('src/billing/charges.ts');
  });
});
