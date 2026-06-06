import { promises as fs } from 'node:fs';
import path from 'node:path';
import { relPosix, splitPath } from '../util/paths.js';

/** A workspace package: its name, directory, and the tokens that identify it. */
export interface PackageInfo {
  name: string;
  /** Repo-relative posix dir, e.g. "packages/server". */
  dir: string;
  description: string;
  /** Lowercased identifying tokens (name + dir + a few description words). */
  tokens: string[];
}

export interface Workspace {
  isMonorepo: boolean;
  packages: PackageInfo[];
}

const SKIP = new Set([
  'node_modules', '.git', 'dist', 'build', 'out', 'coverage', '.next', '.turbo', '.cache',
  'examples', 'example', 'fixtures', 'fixture', 'e2e', 'docs', 'website', 'sandbox',
  'playground', '.changeset', 'scripts', 'benchmark', 'benchmarks', 'samples', 'demo', 'demos',
  'www', 'integration', 'integrations',
]);

function tokensFor(name: string, dir: string, description: string): string[] {
  const t = new Set<string>();
  for (const seg of name.replace(/^@/, '').split(/[/@]/)) {
    for (const x of seg.split(/[-_.]/)) if (x.length >= 2) t.add(x.toLowerCase());
  }
  for (const seg of splitPath(dir)) if (seg.length >= 2) t.add(seg.toLowerCase());
  for (const w of description.toLowerCase().split(/[^a-z0-9]+/)) if (w.length >= 4) t.add(w);
  return [...t];
}

async function hasWorkspaceConfig(root: string): Promise<boolean> {
  try {
    const pj = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8')) as {
      workspaces?: unknown;
    };
    if (pj.workspaces) return true;
  } catch {
    /* no root package.json */
  }
  for (const f of ['pnpm-workspace.yaml', 'lerna.json', 'turbo.json', 'nx.json']) {
    try {
      await fs.access(path.join(root, f));
      return true;
    } catch {
      /* not present */
    }
  }
  return false;
}

/**
 * Detect workspace/package boundaries: every nested package.json (outside
 * node_modules and example/fixture dirs) is a package. Used to make ranking
 * package-aware in monorepos.
 */
export async function detectWorkspace(root: string): Promise<Workspace> {
  const packages: PackageInfo[] = [];

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 4) return;
    let entries: import('node:fs').Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (dir !== root && entries.some((e) => e.isFile() && e.name === 'package.json')) {
      const rel = relPosix(root, dir);
      try {
        const data = JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf8')) as {
          name?: string;
          description?: string;
        };
        const name = data.name ?? rel.split('/').pop() ?? rel;
        packages.push({
          name,
          dir: rel,
          description: data.description ?? '',
          tokens: tokensFor(name, rel, data.description ?? ''),
        });
      } catch {
        /* malformed package.json — skip */
      }
    }
    for (const e of entries) {
      if (!e.isDirectory() || SKIP.has(e.name) || e.name.startsWith('.')) continue;
      await walk(path.join(dir, e.name), depth + 1);
    }
  }

  await walk(root, 0);
  const isMonorepo = (await hasWorkspaceConfig(root)) || packages.length >= 2;
  return { isMonorepo, packages };
}

/** The package owning a file: the one whose dir is the longest matching prefix. */
export function packageOf(packages: PackageInfo[], relPath: string): PackageInfo | undefined {
  let best: PackageInfo | undefined;
  for (const p of packages) {
    if ((relPath === p.dir || relPath.startsWith(p.dir + '/')) && (!best || p.dir.length > best.dir.length)) {
      best = p;
    }
  }
  return best;
}
