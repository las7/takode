import { promises as fs } from 'node:fs';
import path from 'node:path';

const EXCLUDED_DIRS = new Set([
  'node_modules',
  'dist',
  'build',
  'out',
  'coverage',
  'vendor',
  '.git',
  '.takode',
  '.next',
  '.turbo',
  '.cache',
  '.svelte-kit',
  '.venv',
  'venv',
  '__pycache__',
]);

/**
 * Recursively collect source files under `root`. Skips build/dependency/dot dirs
 * and TypeScript declaration files. `keepExt` decides which extensions to retain.
 */
export async function walkSourceFiles(
  root: string,
  keepExt: (ext: string) => boolean,
): Promise<string[]> {
  const results: string[] = [];

  async function walk(dir: string): Promise<void> {
    let entries: import('node:fs').Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (EXCLUDED_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
        await walk(abs);
      } else if (entry.isFile()) {
        if (entry.name.endsWith('.d.ts')) continue;
        if (keepExt(path.extname(entry.name).toLowerCase())) results.push(abs);
      }
    }
  }

  await walk(root);
  return results;
}
