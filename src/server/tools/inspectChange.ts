import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RuntimeContext } from '../../context/RuntimeContext.js';
import { inspectChange, type InspectResult } from '../../features/inspect/index.js';
import { toolResult } from './result.js';

export function registerInspectChange(server: McpServer, ctx: RuntimeContext): void {
  server.registerTool(
    'inspect_change',
    {
      title: 'Inspect Change',
      description:
        'Report what changed in the working tree: changed files, the symbols they affect, the ' +
        'blast radius (which files import the changed code), and the NEW TypeScript errors ' +
        'introduced vs a known-good baseline. Call during/after editing for a focused feedback loop.',
      inputSchema: {},
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async () => {
      const result = await inspectChange(ctx);
      return toolResult(renderInspect(result), result);
    },
  );
}

export function renderInspect(r: InspectResult): string {
  const lines: string[] = [`## inspect_change`, r.summary, ''];

  if (r.changedFiles.length > 0) {
    lines.push('### Changed files');
    for (const f of r.changedFiles) {
      const syms = f.affectedSymbols.map((s) => `${s.name}${s.exported ? '*' : ''}`).join(', ');
      lines.push(
        `- ${f.path} [${f.status}]${f.lang ? ` (${f.lang})` : ''}${syms ? ` — affected: ${syms}` : ''}`,
      );
    }
    lines.push('');
  }

  const blast = r.blastRadius.filter((b) => b.importers.length > 0);
  if (blast.length > 0) {
    lines.push('### Blast radius');
    for (const b of blast) {
      const exp = b.changedExports.length ? ` (changed exports: ${b.changedExports.join(', ')})` : '';
      lines.push(`- ${b.file} → imported by ${b.importers.length}: ${b.importers.join(', ')}${exp}`);
    }
    lines.push('');
  }

  lines.push(`### New TypeScript errors (${r.newDiagnosticCount})`);
  if (r.newDiagnosticCount === 0) {
    lines.push('- none');
  } else {
    for (const d of r.newDiagnostics) {
      lines.push(`- ${d.file}:${d.line} [${d.category}] TS${d.code}: ${d.message}`);
    }
  }
  lines.push('');

  if (r.notes.length > 0) {
    lines.push('### Notes');
    for (const n of r.notes) lines.push(`- ${n}`);
  }

  return lines.join('\n').trim();
}
