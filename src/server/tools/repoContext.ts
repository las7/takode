import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RuntimeContext } from '../../context/RuntimeContext.js';
import { repoContext, type RepoContextResult } from '../../features/context/index.js';
import { toolResult } from './result.js';

export function registerRepoContext(server: McpServer, ctx: RuntimeContext): void {
  server.registerTool(
    'repo_context',
    {
      title: 'Repo Context',
      description:
        'The team-authoritative context for this repo: the canonical commands to run ' +
        '(typecheck/test/lint), the important files, where each layer lives, and test↔area maps — ' +
        'from a committed takode.config.json (team intent) with auto-derived fallback. Use it so ' +
        "you follow this team's conventions and run the commands they consider authoritative.",
      inputSchema: {},
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async () => {
      const result = await repoContext(ctx);
      return toolResult(renderContext(result), result);
    },
  );
}

export function renderContext(r: RepoContextResult): string {
  const lines: string[] = [`## repo_context`, `source: ${r.source} (package manager: ${r.packageManager})`, ''];
  lines.push('### Authoritative commands');
  for (const [k, v] of Object.entries(r.commands)) if (v) lines.push(`- ${k}: \`${v}\``);
  lines.push('');
  if (r.importantFiles.length) {
    lines.push('### Important files');
    for (const f of r.importantFiles) lines.push(`- ${f.path} — ${f.why}`);
    lines.push('');
  }
  if (r.placement.length) {
    lines.push('### Where things live');
    for (const p of r.placement) lines.push(`- ${p.role}: ${p.dir}/`);
    lines.push('');
  }
  const areas = Object.entries(r.testAreaMap);
  if (areas.length) {
    lines.push('### Test ↔ area map');
    for (const [area, tests] of areas) lines.push(`- ${area}: ${tests.join(', ')}`);
    lines.push('');
  }
  for (const n of r.notes) lines.push(`> ${n}`);
  return lines.join('\n').trim();
}
