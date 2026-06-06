import type { RuntimeContext } from '../../context/RuntimeContext.js';
import { loadConfig } from '../../config/load.js';
import { detectPackageManager, runScript } from '../../repo/packageManager.js';
import type { ScriptKind } from '../../repo/scripts.js';

export interface RepoContextResult {
  /** Whether the authoritative bits came from a committed config or were derived. */
  source: 'config' | 'derived' | 'mixed';
  /** The canonical commands the team wants run (so every agent uses the same ones). */
  commands: { typecheck?: string; test?: string; lint?: string };
  importantFiles: { path: string; why: string }[];
  /** Where each layer lives (placement conventions). */
  placement: { role: string; dir: string }[];
  /** Area → tests mapping (team-authored). */
  testAreaMap: Record<string, string[]>;
  packageManager: string;
  notes: string[];
}

const ROLES: { role: string; re: RegExp }[] = [
  { role: 'routes', re: /(^|\/)(routes|pages|app)(\/|$)/ },
  { role: 'components', re: /(^|\/)components(\/|$)/ },
  { role: 'server logic', re: /(^|\/)(server|api|backend|services?)(\/|$)/ },
  { role: 'hooks', re: /(^|\/)hooks(\/|$)/ },
];

function roleDir(p: string, re: RegExp): string | null {
  const m = re.exec(p);
  if (!m) return null;
  const name = m[0].replace(/\//g, '');
  const idx = p.indexOf(name);
  return idx < 0 ? null : p.slice(0, idx + name.length);
}

/**
 * The team-authoritative context layer: the canonical commands, important files,
 * placement conventions, and test↔area maps — sourced from a committed
 * takode.config.json (team *intent*) with auto-derived fallback. This is what makes
 * every agent on a team orient and validate the SAME way; grep/LSP can't provide it
 * because it's a decision, not a code fact.
 */
export async function repoContext(ctx: RuntimeContext): Promise<RepoContextResult> {
  const { index, root } = ctx;
  const config = await loadConfig(root);
  const pm = detectPackageManager(root);
  const notes: string[] = [];
  let usedConfig = false;
  let usedDerived = false;

  const authoritative = config.authoritativeCommands ?? {};
  const command = (kind: ScriptKind): string | undefined => {
    const pinned = authoritative[kind as 'typecheck' | 'test' | 'lint'];
    if (pinned) {
      usedConfig = true;
      return runScript(pm, pinned);
    }
    const detected = index.scriptsByKind(kind)[0];
    if (detected) {
      usedDerived = true;
      return runScript(pm, detected.name);
    }
    return undefined;
  };
  const commands = {
    typecheck: command('typecheck'),
    test: command('test'),
    lint: command('lint'),
  };

  let importantFiles: { path: string; why: string }[];
  if (config.importantFiles?.length) {
    usedConfig = true;
    importantFiles = config.importantFiles.map((p) => ({ path: p, why: 'team-flagged in takode.config' }));
  } else {
    usedDerived = true;
    importantFiles = index
      .allFiles()
      .filter((f) => !f.isTest)
      .map((f) => ({ f, n: index.importersOf(f.path).length }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 5)
      .filter((x) => x.n > 0)
      .map((x) => ({ path: x.f.path, why: `imported by ${x.n} files (hub)` }));
  }

  const placementMap = new Map<string, Map<string, number>>();
  for (const f of index.allFiles()) {
    for (const { role, re } of ROLES) {
      const dir = roleDir(f.path, re);
      if (!dir) continue;
      const byDir = placementMap.get(role) ?? new Map<string, number>();
      byDir.set(dir, (byDir.get(dir) ?? 0) + 1);
      placementMap.set(role, byDir);
    }
  }
  const placement = [...placementMap.entries()].map(([role, byDir]) => ({
    role,
    dir: [...byDir.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '',
  }));

  const testAreaMap = config.testAreaMap ?? {};
  if (Object.keys(testAreaMap).length) usedConfig = true;

  if (!config.authoritativeCommands && !config.importantFiles?.length) {
    notes.push(
      'No takode.config.json overrides — context is auto-derived. Commit a takode.config.json to make commands/important-files/test-maps team-authoritative (so every agent agrees).',
    );
  }

  return {
    source: usedConfig && usedDerived ? 'mixed' : usedConfig ? 'config' : 'derived',
    commands,
    importantFiles,
    placement,
    testAreaMap,
    packageManager: pm,
    notes,
  };
}
