import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildContext } from '../../context/RuntimeContext.js';
import { prepareTask } from './index.js';
import { detectWorkspace, packageOf } from '../../repo/workspace.js';
import { inferTargetPackage } from './workspaceScope.js';

let dir: string;

async function write(rel: string, content: string): Promise<void> {
  const abs = path.join(dir, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, content);
}

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'takode-ws-'));
  // Dirs are p1/p2 (no domain hint); the package.json NAME carries the domain.
  await write('package.json', JSON.stringify({ name: 'root', workspaces: ['packages/*'] }));
  await write(
    'tsconfig.json',
    JSON.stringify({ compilerOptions: { strict: true, moduleResolution: 'node', noEmit: true, skipLibCheck: true }, include: ['packages'] }),
  );
  await write('packages/p1/package.json', JSON.stringify({ name: '@acme/web-client' }));
  await write('packages/p2/package.json', JSON.stringify({ name: '@acme/api-server' }));
  // Identical symbol in both packages — path/symbol signals cannot disambiguate.
  await write('packages/p1/src/handler.ts', 'export function handleRequest(req: unknown) {\n  return req;\n}\n');
  await write('packages/p2/src/handler.ts', 'export function handleRequest(req: unknown) {\n  return req;\n}\n');
});

afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('workspace-package scoping (monorepo)', () => {
  it('detects packages and maps files to them', async () => {
    const ws = await detectWorkspace(dir);
    expect(ws.isMonorepo).toBe(true);
    expect(ws.packages.map((p) => p.name).sort()).toEqual(['@acme/api-server', '@acme/web-client']);
    expect(packageOf(ws.packages, 'packages/p2/src/handler.ts')?.dir).toBe('packages/p2');
  });

  it('infers the target package from the package name in the prompt', async () => {
    const ws = await detectWorkspace(dir);
    const t = inferTargetPackage(ws.packages, ['fix', 'handlerequest', 'api', 'server']);
    expect(t?.pkg.dir).toBe('packages/p2');
  });

  it('boosts the targeted package so its file ranks first despite an identical sibling', async () => {
    const ctx = await buildContext(dir);
    const r = await prepareTask(ctx, 'fix handleRequest in the api server');
    expect(r.workspace.detected).toBe(true);
    expect(r.workspace.target_package).toBe('packages/p2');
    expect(r.workspace.boosted).toContain('packages/p2/src/handler.ts');
    // the api-server package's file wins over the identical web-client one
    expect(r.files[0]?.path).toBe('packages/p2/src/handler.ts');
  });
});
