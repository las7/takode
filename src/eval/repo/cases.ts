import { exec } from '../../util/exec.js';

/** A replay case derived from a real commit: do what the message says; ground truth
 *  = the source files the commit changed (evaluated at the PARENT/pre-change state). */
export interface RepoCase {
  sha: string;
  subject: string;
  /** Natural-language task (commit subject, stripped of prefixes/issue refs). */
  task: string;
  /** All changed source files (non-.d.ts), repo-relative posix. */
  changedSource: string[];
  /** Non-test source files that existed at the parent (M/R) — the orientation targets. */
  modifiedExisting: string[];
  /** Source files added by the commit (don't exist at parent). */
  added: string[];
  /** Changed test files. */
  tests: string[];
}

export const SOURCE_RE = /\.(ts|tsx|js|jsx|mts|cts)$/i;

export function isTestPath(p: string): boolean {
  return /(\.(test|spec)\.[mc]?[jt]sx?$|(^|\/)(__tests__|__test__|tests?)\/)/i.test(p);
}

export function cleanSubject(s: string): string {
  return s
    .replace(/^(\w+)(\([^)]*\))?!?:\s*/, '') // conventional-commit prefix (feat:, fix(scope):)
    .replace(/\s*\(#\d+\)\s*$/, '') // trailing (#123)
    .replace(/\s+#\d+\b/g, '') // inline issue refs
    .trim();
}

export function isBadSubject(s: string): boolean {
  if (s.length < 10 || s.length > 140) return true;
  return /^(merge|revert|release|bump|publish|wip|v?\d+\.\d+\.\d+|chore\(deps|update dependencies|lint|format|prettier|typo)\b/i.test(
    s,
  );
}

function parseNameStatus(out: string): { status: string; file: string }[] {
  const rows: { status: string; file: string }[] = [];
  for (const line of out.split('\n')) {
    if (!line.trim()) continue;
    const cols = line.split('\t');
    const status = cols[0]?.[0] ?? '';
    const file = cols[cols.length - 1] ?? ''; // renames put the new path last
    if (file) rows.push({ status, file });
  }
  return rows;
}

/**
 * Derive replay cases from a repo's recent history: multi-file, descriptively-named,
 * non-merge commits that change a handful of source files. Deterministic (most
 * recent qualifying commits first).
 */
export async function casesFromGit(
  repoDir: string,
  opts: { n: number; minFiles?: number; maxFiles?: number },
): Promise<RepoCase[]> {
  const minFiles = opts.minFiles ?? 2;
  const maxFiles = opts.maxFiles ?? 6;
  const log = await exec(
    'git',
    ['-C', repoDir, 'log', '--no-merges', '--format=%H%x1f%s', '-n', String(opts.n * 14)],
    { timeoutMs: 30000 },
  );

  const cases: RepoCase[] = [];
  for (const line of log.stdout.split('\n')) {
    if (cases.length >= opts.n) break;
    if (!line.trim()) continue;
    const sep = line.indexOf('\x1f');
    if (sep < 0) continue;
    const sha = line.slice(0, sep);
    const subject = line.slice(sep + 1);
    if (!sha || isBadSubject(subject)) continue;

    const parent = await exec('git', ['-C', repoDir, 'rev-parse', '--verify', '-q', `${sha}^`], {
      timeoutMs: 10000,
    });
    if (parent.code !== 0) continue; // root commit — no pre-change state

    const ns = await exec('git', ['-C', repoDir, 'show', '--name-status', '--format=', sha], {
      timeoutMs: 15000,
    });

    const changedSource: string[] = [];
    const modifiedExisting: string[] = [];
    const added: string[] = [];
    const tests: string[] = [];
    for (const { status, file } of parseNameStatus(ns.stdout)) {
      if (!SOURCE_RE.test(file) || /\.d\.ts$/i.test(file)) continue;
      changedSource.push(file);
      if (isTestPath(file)) tests.push(file);
      else if (status === 'A') added.push(file);
      else modifiedExisting.push(file);
    }

    if (modifiedExisting.length < minFiles || modifiedExisting.length > maxFiles) continue;
    // Quality gate: a usable task needs at least two meaningful words (drop terse /
    // symbol-only subjects like "$path" that aren't natural-language tasks).
    const task = cleanSubject(subject);
    if ((task.match(/[a-zA-Z]{3,}/g) ?? []).length < 2) continue;
    cases.push({
      sha,
      subject,
      task,
      changedSource,
      modifiedExisting,
      added,
      tests,
    });
  }
  return cases;
}
