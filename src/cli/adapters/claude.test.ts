import { describe, it, expect } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { installClaude } from './claude.js';

describe('installClaude (M6)', () => {
  it('creates .mcp.json with the takode server (project scope)', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'takode-install-'));
    try {
      const res = await installClaude({
        root: dir,
        scope: 'project',
        entry: { command: 'npx', args: ['-y', 'takode', 'start'] },
      });
      expect(res.created).toBe(true);
      expect(res.file).toBe(path.join(dir, '.mcp.json'));
      const data = JSON.parse(await fs.readFile(res.file, 'utf8'));
      expect(data.mcpServers.takode).toEqual({ command: 'npx', args: ['-y', 'takode', 'start'] });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('preserves existing servers and unrelated keys when merging', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'takode-install-'));
    try {
      await fs.writeFile(
        path.join(dir, '.mcp.json'),
        JSON.stringify({ mcpServers: { other: { command: 'x', args: [] } }, somethingElse: true }),
      );
      const res = await installClaude({
        root: dir,
        scope: 'project',
        entry: { command: 'node', args: ['d.js', 'start'] },
      });
      expect(res.created).toBe(false);
      const data = JSON.parse(await fs.readFile(res.file, 'utf8'));
      expect(data.mcpServers.other).toEqual({ command: 'x', args: [] });
      expect(data.mcpServers.takode.command).toBe('node');
      expect(data.somethingElse).toBe(true);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
