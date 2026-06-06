import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RuntimeContext } from '../../context/RuntimeContext.js';
import { impactOf, type ImpactResult } from '../../features/impact/index.js';
import { toolResult } from './result.js';

export function registerImpactOf(server: McpServer, ctx: RuntimeContext): void {
  server.registerTool(
    'impact_of',
    {
      title: 'Impact Of',
      description:
        'Before changing a symbol or file, see its blast radius: the PRECISE call sites ' +
        '(real references, not grep) across the repo, the tests guarding them, and the symbols ' +
        'involved. Call this when changing a signature/type/contract so you update every call ' +
        'site instead of missing some.',
      inputSchema: {
        file: z.string().optional().describe('Repo-relative file whose exported symbols to trace'),
        symbol: z.string().optional().describe('A specific exported symbol name to trace'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ file, symbol }) => {
      const result = await impactOf(ctx, { file, symbol });
      return toolResult(renderImpact(result), result);
    },
  );
}

export function renderImpact(r: ImpactResult): string {
  const lines: string[] = [`## impact_of`, r.summary, ''];
  if (r.target) {
    lines.push(`Tracing: ${r.target.symbols.join(', ')} (defined in ${r.target.file})`, '');
  }
  const precise = r.impactedFiles.filter((f) => !f.isTest && f.precise);
  const textual = r.impactedFiles.filter((f) => !f.isTest && !f.precise);
  if (precise.length > 0) {
    lines.push('### Call sites — precise (update these)');
    for (const f of precise) lines.push(`- ${f.path} — ${f.refCount} ref(s) to ${f.viaSymbols.join(', ')}`);
    lines.push('');
  }
  if (textual.length > 0) {
    lines.push('### Also mentions (textual — verify)');
    for (const f of textual) lines.push(`- ${f.path} — mentions ${f.viaSymbols.join(', ')}`);
    lines.push('');
  }
  if (r.tests.length > 0) {
    lines.push('### Tests guarding the change');
    for (const t of r.tests) lines.push(`- ${t}`);
    lines.push('');
  }
  if (r.notes.length > 0) for (const n of r.notes) lines.push(`> ${n}`);
  return lines.join('\n').trim();
}
