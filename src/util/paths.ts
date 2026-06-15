import path from 'node:path';

/** Normalize an OS path to posix separators (repo paths are always posix). */
export function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

/** Repo-relative posix path for an absolute path under `root`. */
export function relPosix(root: string, abs: string): string {
  return toPosix(path.relative(root, abs));
}

/** Lowercased file extension including the dot, e.g. ".ts". Empty string if none. */
export function extname(p: string): string {
  return path.extname(p).toLowerCase();
}

/** Path segments (directories + filename without extension), e.g. "src/team/invites.ts" → ["src","team","invites"]. */
export function splitPath(relPath: string): string[] {
  return relPath
    .replace(/\.[^./]+$/, '')
    .split('/')
    .filter((s) => s.length > 0);
}
