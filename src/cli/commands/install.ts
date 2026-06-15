import { resolveRoot } from '../../context/RuntimeContext.js';
import { installClaude, type McpServerEntry, type InstallScope } from '../adapters/claude.js';
import { log } from '../../util/log.js';

export interface InstallOptions {
  scope?: string;
  local?: boolean;
  root?: string;
}

/** `takode install <agent>` — wire takode into an agent's MCP config. */
export async function runInstall(agent: string, opts: InstallOptions): Promise<void> {
  const root = resolveRoot(opts.root);
  const scope: InstallScope = opts.scope === 'user' ? 'user' : 'project';
  const entry = buildEntry(opts.local ?? false);

  switch (agent) {
    case 'claude': {
      const res = await installClaude({ root, scope, entry });
      log.info(`${res.created ? 'created' : 'updated'} ${res.file} (scope=${scope})`);
      log.info(`takode server command: ${entry.command} ${entry.args.join(' ')}`);
      if (scope === 'project') {
        log.info('Claude Code will prompt to approve this project server on first use.');
      }
      break;
    }
    default:
      log.error(`unknown agent "${agent}". Supported: claude (codex/cursor/cline coming soon).`);
      process.exitCode = 1;
  }
}

function buildEntry(local: boolean): McpServerEntry {
  if (local) {
    // Point the agent at THIS running build (dev / unpublished use).
    return { command: process.execPath, args: [process.argv[1] ?? 'dist/index.js', 'start'] };
  }
  return { command: 'npx', args: ['-y', 'takode', 'start'] };
}
