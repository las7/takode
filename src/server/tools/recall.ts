import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RuntimeContext } from '../../context/RuntimeContext.js';
import { recall, type RecallResult } from '../../features/recall/index.js';
import { toolResult } from './result.js';

export function registerRecall(server: McpServer, ctx: RuntimeContext): void {
  server.registerTool(
    'recall',
    {
      title: 'Recall',
      description:
        "Institutional memory: find how SIMILAR changes were done in this repo's history — the " +
        'most-similar past commits and the files they touched — so you mirror real precedent. ' +
        'Answers "how do we usually do this here?", which grep and a fresh agent cannot.',
      inputSchema: {
        task: z.string().describe('The task in natural language, e.g. "add a new runtime adapter"'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ task }) => {
      const result = await recall(ctx, task);
      return toolResult(renderRecall(result), result);
    },
  );
}

export function renderRecall(r: RecallResult): string {
  const lines: string[] = [`## recall`, r.summary, ''];
  if (r.suggestedFiles.length > 0) {
    lines.push('### Files similar past changes touched');
    for (const f of r.suggestedFiles) lines.push(`- ${f.path}  (${f.commits} of the similar changes)`);
    lines.push('');
  }
  if (r.similarChanges.length > 0) {
    lines.push('### Similar past changes (mirror these)');
    for (const c of r.similarChanges) {
      lines.push(`- ${c.sha} ${c.subject}`);
      lines.push(`    touched: ${c.files.slice(0, 6).join(', ')}`);
    }
  }
  if (r.lowConfidence) lines.push('', '> Low confidence: no strongly similar history.');
  return lines.join('\n').trim();
}
