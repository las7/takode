import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { RuntimeContext } from '../context/RuntimeContext.js';
import { registerInspectChange } from './tools/inspectChange.js';
import { registerValidateChange } from './tools/validateChange.js';
import { registerPrepareTask } from './tools/prepareTask.js';
import { registerImpactOf } from './tools/impactOf.js';
import { registerSearch } from './tools/search.js';
import { registerRecall } from './tools/recall.js';
import { registerRepoContext } from './tools/repoContext.js';

// Kept in sync with package.json manually; package.json lives outside `src` (rootDir)
// so importing it would pull it into the build and break the rootDir boundary.
export const SERVER_NAME = 'takode';
export const SERVER_VERSION = '0.0.1';

/**
 * Builds the takode MCP server and registers its tools.
 *
 * `ping` (a health check) is always registered. The repo-aware tools
 * (`inspect_change`, and later `validate_change` / `prepare_task`) are registered
 * only when a RuntimeContext is supplied — each delegates to a pure `features/*`
 * function.
 */
export function createServer(ctx?: RuntimeContext): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  server.registerTool(
    'ping',
    {
      title: 'Ping',
      description:
        'Health check for the takode MCP server. Returns "pong" and the server version. ' +
        'Call this to confirm takode is reachable before using its other tools.',
      // inputSchema is a Zod *raw shape* (an object of validators), not a z.object().
      inputSchema: { message: z.string().optional().describe('Optional message to echo back') },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ message }) => {
      const echoed = message ? `pong: ${message}` : 'pong';
      return {
        content: [{ type: 'text', text: `${echoed} (takode v${SERVER_VERSION})` }],
        structuredContent: { ok: true, version: SERVER_VERSION, echo: message ?? null },
      };
    },
  );

  if (ctx) {
    registerRepoContext(server, ctx);
    registerPrepareTask(server, ctx);
    registerSearch(server, ctx);
    registerRecall(server, ctx);
    registerImpactOf(server, ctx);
    registerInspectChange(server, ctx);
    registerValidateChange(server, ctx);
  }

  return server;
}
