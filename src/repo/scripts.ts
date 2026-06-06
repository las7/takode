import { promises as fs } from 'node:fs';
import path from 'node:path';

export type ScriptKind = 'typecheck' | 'test' | 'lint' | 'build' | 'other';

export interface ScriptInfo {
  name: string;
  command: string;
  kind: ScriptKind;
}

/**
 * Classify an npm script by its command (and name) into the validation buckets
 * `validate_change` cares about. Order matters: `tsc --noEmit` is a typecheck,
 * but a bare `tsc` is a build.
 */
export function classifyScript(name: string, command: string): ScriptKind {
  const n = name.toLowerCase();
  const c = command.toLowerCase();
  const has = (re: RegExp): boolean => re.test(c);

  if (n.includes('typecheck') || has(/\bvue-tsc\b/) || (has(/\btsc\b/) && has(/--noemit/))) {
    return 'typecheck';
  }
  if (has(/\beslint\b/) || has(/\bbiome\b/) || has(/\boxlint\b/)) return 'lint';
  if (
    has(/\bvitest\b/) ||
    has(/\bjest\b/) ||
    has(/\bmocha\b/) ||
    has(/\bava\b/) ||
    has(/node\s+--test/) ||
    has(/\bplaywright\b/) ||
    has(/\bcypress\b/) ||
    has(/\bpytest\b/)
  ) {
    return 'test';
  }
  if (
    has(/\btsup\b/) ||
    has(/\btsc\b/) ||
    has(/\b(vite|next|rollup|webpack|esbuild|rspack|turbo)\b/) ||
    n === 'build'
  ) {
    return 'build';
  }
  return 'other';
}

export async function loadPackageScripts(root: string): Promise<ScriptInfo[]> {
  try {
    const raw = await fs.readFile(path.join(root, 'package.json'), 'utf8');
    const pkg = JSON.parse(raw) as { scripts?: Record<string, string> };
    const scripts = pkg.scripts ?? {};
    return Object.entries(scripts).map(([name, command]) => ({
      name,
      command,
      kind: classifyScript(name, command),
    }));
  } catch {
    return [];
  }
}
