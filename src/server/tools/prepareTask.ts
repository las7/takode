import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RuntimeContext } from '../../context/RuntimeContext.js';
import { prepareTask, type PrepareResult } from '../../features/prepare/index.js';
import { toolResult } from './result.js';

export function registerPrepareTask(server: McpServer, ctx: RuntimeContext): void {
  server.registerTool(
    'prepare_task',
    {
      title: 'Prepare Task',
      description:
        'Before editing, find what matters for a task: the relevant files, symbols, likely tests, ' +
        'project conventions to mirror, and the validation commands to run — each with a reason. ' +
        'Call this first so you edit the right files instead of guessing.',
      inputSchema: {
        task: z.string().describe('The task in natural language, e.g. "add team invite flow"'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ task }) => {
      const result = await prepareTask(ctx, task);
      return toolResult(renderPrepare(result), result);
    },
  );
}

export function renderPrepare(r: PrepareResult): string {
  const lines: string[] = [`## prepare_task`, r.summary, ''];

  lines.push(
    `Understood: entities [${r.queryUnderstanding.entities.join(', ')}]` +
      (r.queryUnderstanding.actionVerb ? `, action "${r.queryUnderstanding.actionVerb}"` : '') +
      `, confidence ${r.confidence}.`,
    '',
  );

  lines.push('### Relevant files');
  if (r.files.length === 0) lines.push('- (none found with confidence)');
  for (const f of r.files) {
    lines.push(`- ${f.path}  (${f.score.toFixed(2)}) — ${f.reason}  [${f.sources.join(', ')}]`);
  }
  lines.push('');

  if (r.symbols.length > 0) {
    lines.push('### Relevant symbols');
    for (const s of r.symbols) lines.push(`- ${s.kind} ${s.name} (${s.file}:${s.line}) — ${s.reason}`);
    lines.push('');
  }

  if (r.tests.length > 0) {
    lines.push('### Likely tests');
    for (const t of r.tests) lines.push(`- ${t.path} — ${t.reason}`);
    lines.push('');
  }

  if (r.workspace.detected && r.workspace.target_package) {
    lines.push('### Workspace');
    lines.push(
      `- monorepo: targeting package ${r.workspace.target_package} (${r.workspace.package_confidence} confidence) — boosted ${r.workspace.boosted.length} files in-package`,
    );
    lines.push('');
  }

  if (r.conventions.length > 0) {
    lines.push('### Conventions');
    for (const c of r.conventions) lines.push(`- [${c.kind}] ${c.message}`);
    lines.push('');
  }

  if (r.validation.length > 0) {
    lines.push('### Validation');
    for (const v of r.validation) lines.push(`- \`${v.cmd}\` — ${v.why}`);
    lines.push('');
  }

  if (r.lowConfidenceReason) lines.push(`> Low confidence: ${r.lowConfidenceReason}`);

  return lines.join('\n').trim();
}
