import { describe, it, expect } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer, SERVER_VERSION } from './createServer.js';

describe('takode MCP server (M0)', () => {
  it('lists the ping tool and returns pong + version', async () => {
    const server = createServer();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'takode-test-client', version: '0.0.0' });

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain('ping');

    const result = await client.callTool({ name: 'ping', arguments: { message: 'hi' } });
    const content = result.content as Array<{ type: string; text?: string }>;
    expect(content[0]?.text).toContain('pong: hi');
    expect(content[0]?.text).toContain(SERVER_VERSION);
    expect(result.structuredContent).toMatchObject({ ok: true, echo: 'hi' });

    await client.close();
    await server.close();
  });
});
