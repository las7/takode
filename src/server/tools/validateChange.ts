import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RuntimeContext } from '../../context/RuntimeContext.js';
import { validateChange, type ValidateResult } from '../../features/validate/index.js';
import { toolResult } from './result.js';

export function registerValidateChange(server: McpServer, ctx: RuntimeContext): void {
  server.registerTool(
    'validate_change',
    {
      title: 'Validate Change',
      description:
        'Recommend the commands to run before finishing — typecheck, scoped tests, and lint — ' +
        'derived from what actually changed in the working tree, cheapest-first and each with a ' +
        'reason. takode advises; you run the commands.',
      inputSchema: {},
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async () => {
      const result = await validateChange(ctx);
      return toolResult(renderValidate(result), result);
    },
  );
}

export function renderValidate(r: ValidateResult): string {
  const lines: string[] = [`## validate_change`, r.summary, ''];

  if (r.recommendations.length > 0) {
    lines.push('### Recommended (run in order)');
    for (const rec of r.recommendations) {
      lines.push(`${rec.priority}. \`${rec.command}\`  [${rec.scope}]`);
      lines.push(`   — ${rec.reason}`);
    }
    lines.push('');
  }

  if (r.skipped.length > 0) {
    lines.push('### Skipped');
    for (const s of r.skipped) lines.push(`- ${s.what}: ${s.reason}`);
    lines.push('');
  }

  if (r.notes.length > 0) {
    lines.push('### Notes');
    for (const n of r.notes) lines.push(`- ${n}`);
  }

  return lines.join('\n').trim();
}
