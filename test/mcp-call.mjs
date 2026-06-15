// Spawn the built takode server in a given repo and call one tool via a real MCP
// client. Usage: node test/mcp-call.mjs <cwd> <toolName>
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const cwd = process.argv[2];
const tool = process.argv[3];
const args = process.argv[4] ? JSON.parse(process.argv[4]) : {};
const dist = fileURLToPath(new URL('../dist/index.js', import.meta.url));

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [dist, 'start'],
  cwd,
  stderr: 'inherit',
});
const client = new Client({ name: 'takode-cli-check', version: '0' });
await client.connect(transport);

await client.listTools();
const res = await client.callTool({ name: tool, arguments: args });
for (const c of res.content ?? []) if (c.type === 'text') console.log(c.text);

await client.close();
