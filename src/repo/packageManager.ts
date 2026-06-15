import { existsSync } from 'node:fs';
import path from 'node:path';

export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun';

/** Detect the package manager from lockfiles (defaults to npm). */
export function detectPackageManager(root: string): PackageManager {
  if (existsSync(path.join(root, 'pnpm-lock.yaml'))) return 'pnpm';
  if (existsSync(path.join(root, 'yarn.lock'))) return 'yarn';
  if (existsSync(path.join(root, 'bun.lockb')) || existsSync(path.join(root, 'bun.lock'))) {
    return 'bun';
  }
  return 'npm';
}

/** Format a package.json script invocation, optionally passing args to the script. */
export function runScript(pm: PackageManager, name: string, args: string[] = []): string {
  const a = args.join(' ').trim();
  if (a.length === 0) {
    return pm === 'npm' ? `npm run ${name}` : pm === 'bun' ? `bun run ${name}` : `${pm} ${name}`;
  }
  // npm requires `--` to forward args to the underlying binary.
  if (pm === 'npm') return `npm run ${name} -- ${a}`;
  if (pm === 'bun') return `bun run ${name} ${a}`;
  return `${pm} ${name} ${a}`;
}

/** Format a one-off binary invocation (no package.json script). */
export function runBin(pm: PackageManager, bin: string, args: string[] = []): string {
  const a = args.join(' ').trim();
  const tail = a ? ` ${a}` : '';
  if (pm === 'pnpm') return `pnpm exec ${bin}${tail}`;
  if (pm === 'yarn') return `yarn ${bin}${tail}`;
  if (pm === 'bun') return `bunx ${bin}${tail}`;
  return `npx ${bin}${tail}`;
}
