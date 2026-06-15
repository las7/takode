import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './createServer.js';
import { buildContext } from '../context/RuntimeContext.js';
import { log } from '../util/log.js';

/**
 * Boots the takode MCP server over stdio. The stdio transport owns stdout for
 * JSON-RPC framing; this process stays alive as long as stdin is open.
 */
export async function runStdio(): Promise<void> {
  const ctx = await buildContext();
  const server = createServer(ctx);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log.info(
    `MCP server running over stdio (pid ${process.pid}); root=${ctx.root}, ` +
      `files=${ctx.index.allFiles().length}, baseline=${ctx.baseline.exists ? ctx.baseline.size : 'none'}`,
  );
}
