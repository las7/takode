import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RuntimeContext } from '../../context/RuntimeContext.js';
import { search, type SearchResult } from '../../features/search/index.js';
import { toolResult } from './result.js';

export function registerSearch(server: McpServer, ctx: RuntimeContext): void {
  server.registerTool(
    'search',
    {
      title: 'Search',
      description:
        'Lexical code search (grep, subsumed) where every hit is annotated with its enclosing ' +
        'symbol, the file role (test/source), and workspace package — grouped by file and limited ' +
        'to source files (no node_modules/dist). Use it like grep, but you get back what each ' +
        'match *is*, not just a line.',
      inputSchema: {
        query: z.string().describe('Search pattern (regex by default; smart-case)'),
        fixed: z.boolean().optional().describe('Treat the query as a literal string, not regex'),
        ignoreCase: z.boolean().optional().describe('Force case-insensitive (default: smart-case)'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ query, fixed, ignoreCase }) => {
      const result = await search(ctx, { query, fixed, ignoreCase });
      return toolResult(renderSearch(result), result);
    },
  );
}

export function renderSearch(r: SearchResult): string {
  const lines: string[] = [`## search`, r.summary, ''];
  for (const f of r.files) {
    const tag = [f.lang, f.isTest ? 'test' : null, f.pkg].filter(Boolean).join(', ');
    lines.push(`### ${f.path}${tag ? ` (${tag})` : ''}`);
    for (const m of f.matches) {
      const where = m.symbol ? ` [${m.symbolKind} ${m.symbol}]` : '';
      lines.push(`  ${m.line}:${where} ${m.text}`);
    }
  }
  if (r.truncated) lines.push('', '> results truncated — narrow the query.');
  return lines.join('\n').trim();
}
