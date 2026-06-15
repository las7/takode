import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildContext } from '../../context/RuntimeContext.js';
import { prepareTask } from './index.js';

let dir: string;

async function write(rel: string, content: string): Promise<void> {
  const abs = path.join(dir, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, content);
}

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'takode-prepare-'));
  await write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: { strict: true, jsx: 'react-jsx', module: 'commonjs', moduleResolution: 'node', noEmit: true, skipLibCheck: true },
      include: ['src'],
    }),
  );
  // The "invite feature" — the right answer.
  await write(
    'src/server/team/invites.ts',
    "export type TeamMemberRole = 'admin' | 'member';\nexport function createTeamInvite(teamId: string, email: string, role: TeamMemberRole) {\n  return { teamId, email, role };\n}\n",
  );
  await write(
    'src/components/InviteMemberModal.tsx',
    'export function InviteMemberModal(props: { teamId: string }) {\n  return null;\n}\n',
  );
  await write(
    'src/routes/team/settings.tsx',
    "import { InviteMemberModal } from '../../components/InviteMemberModal';\nimport { createTeamInvite } from '../../server/team/invites';\nimport { useCurrentTeam } from '../../hooks/useCurrentTeam';\nexport function TeamSettingsPage() {\n  const team = useCurrentTeam();\n  void createTeamInvite; void InviteMemberModal; void team;\n  return null;\n}\n",
  );
  await write('src/hooks/useCurrentTeam.ts', "export function useCurrentTeam() {\n  return { id: 'team_1' };\n}\n");
  await write(
    'src/server/team/team-invites.test.ts',
    "import { createTeamInvite } from './invites';\nexport const t = createTeamInvite('a', 'b', 'member');\n",
  );
  // Noise — must NOT dominate.
  await write('src/components/Button.tsx', 'export function Button() {\n  return null;\n}\n');
  await write('src/server/billing/charges.ts', 'export function createCharge() {\n  return 1;\n}\n');
  await write('src/utils/format.ts', "export function formatDate() {\n  return '';\n}\n");
  await write('src/utils/index.ts', "export * from './format';\n");
});

afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('prepare_task ranking (M7)', () => {
  it('finds the invite feature files/symbols/tests/conventions and rejects noise', async () => {
    const ctx = await buildContext(dir);
    const r = await prepareTask(ctx, 'Add team invite flow');

    const files = r.files.map((f) => f.path);
    // the three core files surface
    expect(files).toContain('src/server/team/invites.ts');
    expect(files).toContain('src/components/InviteMemberModal.tsx');
    expect(files).toContain('src/routes/team/settings.tsx');
    // the exact-symbol file is among the very top (don't over-constrain to #1 —
    // the realistic benchmark, not a hand-authored assertion, drives ranking tuning)
    expect(r.files.slice(0, 3).map((f) => f.path)).toContain('src/server/team/invites.ts');

    // noise stays out of the focused result
    expect(files).not.toContain('src/components/Button.tsx');
    expect(files).not.toContain('src/server/billing/charges.ts');
    expect(files).not.toContain('src/utils/index.ts');

    // symbols
    expect(r.symbols.map((s) => s.name)).toContain('createTeamInvite');

    // tests
    expect(r.tests.map((t) => t.path)).toContain('src/server/team/team-invites.test.ts');

    // convention: an invite flow already exists → mirror it
    const mirror = r.conventions.find((c) => c.kind === 'existing-similar-feature');
    expect(mirror?.evidence).toBe('src/server/team/invites.ts');

    // every returned file carries a reason + sources (explained, not a dump)
    expect(r.files.every((f) => f.reason.length > 0 && f.sources.length > 0)).toBe(true);
    expect(r.confidence).not.toBe('low');
  });

  it('reports low confidence for an out-of-domain task instead of noise', async () => {
    const ctx = await buildContext(dir);
    const r = await prepareTask(ctx, 'Add kubernetes helm chart deployment');
    expect(r.confidence).toBe('low');
    expect(r.lowConfidenceReason).toBeTruthy();
  });
});
