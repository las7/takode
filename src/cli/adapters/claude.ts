import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export interface McpServerEntry {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

export type InstallScope = 'project' | 'user';

export interface InstallResult {
  file: string;
  created: boolean;
}

async function readJsonObject(file: string): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = JSON.parse(await fs.readFile(file, 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Non-destructively merge the takode MCP server into Claude Code's config.
 * Project scope → `<root>/.mcp.json`; user scope → `~/.claude.json`. Both use the
 * `{ "mcpServers": { ... } }` shape. Existing servers and other keys are preserved.
 */
export async function installClaude(opts: {
  root: string;
  scope: InstallScope;
  entry: McpServerEntry;
}): Promise<InstallResult> {
  const file =
    opts.scope === 'user'
      ? path.join(os.homedir(), '.claude.json')
      : path.join(opts.root, '.mcp.json');

  let created = false;
  try {
    await fs.access(file);
  } catch {
    created = true;
  }

  const data = await readJsonObject(file);
  const existing = data.mcpServers;
  const servers: Record<string, unknown> =
    existing && typeof existing === 'object' ? (existing as Record<string, unknown>) : {};
  servers.takode = opts.entry;
  data.mcpServers = servers;

  await fs.writeFile(file, JSON.stringify(data, null, 2) + '\n');
  return { file, created };
}
