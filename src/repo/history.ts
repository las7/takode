import { exec } from '../util/exec.js';

export interface CommitRecord {
  sha: string;
  subject: string;
  body: string;
  /** Source files the commit changed (repo-relative posix; non-.d.ts). */
  files: string[];
}

const SOURCE_RE = /\.(ts|tsx|js|jsx|mts|cts)$/i;
const US = '\x1f'; // field sep
const RS = '\x1e'; // record sep

/**
 * Load recent commit history as institutional memory: each commit's message +
 * the source files it changed, from a single `git log` call. This is what lets
 * takode answer "how were similar changes done here before?" — knowledge no
 * stateless grep/LSP has.
 */
export async function loadHistory(root: string, max = 400): Promise<CommitRecord[]> {
  const res = await exec(
    'git',
    ['-C', root, 'log', '--no-merges', '-n', String(max), '--name-only', `--pretty=format:${RS}%H${US}%s${US}%b${US}`],
    { timeoutMs: 30000 },
  );
  const out: CommitRecord[] = [];
  for (const record of res.stdout.split(RS)) {
    if (!record.trim()) continue;
    const parts = record.split(US);
    const sha = (parts[0] ?? '').trim();
    const subject = parts[1] ?? '';
    const body = parts[2] ?? '';
    const tail = parts[3] ?? '';
    if (!sha) continue;
    const files = tail
      .split('\n')
      .map((s) => s.trim())
      .filter((f) => SOURCE_RE.test(f) && !/\.d\.ts$/i.test(f));
    if (files.length > 0) out.push({ sha, subject, body: body.slice(0, 600), files });
  }
  return out;
}
