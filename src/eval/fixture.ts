import { promises as fs } from 'node:fs';
import path from 'node:path';

export interface EvalCase {
  task: string;
  /** Ground-truth changed files (repo-relative posix). */
  changed: string[];
}

interface Feature {
  area: string;
  domain: string; // plural, used for the server module + dir naming
  noun: string; // PascalCase singular
  verb: string;
}

const FEATURES: Feature[] = [
  { area: 'team', domain: 'invites', noun: 'Invite', verb: 'create' },
  { area: 'team', domain: 'members', noun: 'Member', verb: 'add' },
  { area: 'billing', domain: 'charges', noun: 'Charge', verb: 'create' },
  { area: 'auth', domain: 'sessions', noun: 'Session', verb: 'create' },
];

const singular = (d: string): string => (d.endsWith('s') ? d.slice(0, -1) : d);

async function write(dir: string, rel: string, content: string): Promise<void> {
  const abs = path.join(dir, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, content);
}

/**
 * Generate a small but realistic TS app: each feature has a server module
 * (`{verb}{Noun}` defined in camelCase), a `{Noun}Modal` component, a route, and a
 * co-located test — plus barrel/noise files. The camelCase definitions are exactly
 * what word-boundary grep misses but takode's symbol signal catches.
 */
export async function writeSampleApp(dir: string): Promise<void> {
  await write(
    dir,
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        strict: true,
        jsx: 'react-jsx',
        module: 'commonjs',
        moduleResolution: 'node',
        noEmit: true,
        skipLibCheck: true,
      },
      include: ['src'],
    }),
  );
  await write(
    dir,
    'package.json',
    JSON.stringify({ name: 'sample-app', scripts: { typecheck: 'tsc --noEmit', test: 'vitest run' } }),
  );

  for (const f of FEATURES) {
    await write(
      dir,
      `src/server/${f.area}/${f.domain}.ts`,
      `export type ${f.noun}Status = 'active' | 'pending';\n` +
        `export function ${f.verb}${f.noun}(id: string): ${f.noun}Status {\n  return 'active';\n}\n`,
    );
    await write(
      dir,
      `src/components/${f.noun}Modal.tsx`,
      `export function ${f.noun}Modal() {\n  return null;\n}\n`,
    );
    await write(
      dir,
      `src/routes/${f.area}/${singular(f.domain)}.tsx`,
      `import { ${f.noun}Modal } from '../../components/${f.noun}Modal';\n` +
        `import { ${f.verb}${f.noun} } from '../../server/${f.area}/${f.domain}';\n` +
        `export function ${f.noun}Page() {\n  void ${f.noun}Modal;\n  void ${f.verb}${f.noun};\n  return null;\n}\n`,
    );
    await write(
      dir,
      `src/server/${f.area}/${f.domain}.test.ts`,
      `import { ${f.verb}${f.noun} } from './${f.domain}';\nexport const t = ${f.verb}${f.noun}('x');\n`,
    );
  }

  // Noise: barrel + generic util + a stray component.
  await write(dir, 'src/utils/format.ts', "export function formatDate() {\n  return '';\n}\n");
  await write(dir, 'src/utils/index.ts', "export * from './format';\n");
  await write(dir, 'src/components/Button.tsx', 'export function Button() {\n  return null;\n}\n');
}

export const SAMPLE_CASES: EvalCase[] = [
  {
    task: 'add team invite flow',
    changed: ['src/server/team/invites.ts', 'src/components/InviteModal.tsx', 'src/routes/team/invite.tsx'],
  },
  {
    task: 'add a new team member',
    changed: ['src/server/team/members.ts', 'src/components/MemberModal.tsx', 'src/routes/team/member.tsx'],
  },
  {
    task: 'create a billing charge',
    changed: ['src/server/billing/charges.ts', 'src/components/ChargeModal.tsx', 'src/routes/billing/charge.tsx'],
  },
  {
    task: 'add auth session support',
    changed: ['src/server/auth/sessions.ts', 'src/components/SessionModal.tsx', 'src/routes/auth/session.tsx'],
  },
];
