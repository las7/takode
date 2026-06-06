import { exec } from '../../util/exec.js';
import { cleanSubject, isBadSubject, isTestPath, SOURCE_RE } from '../repo/cases.js';

export interface Candidate {
  sha: string;
  parent: string;
  subject: string;
  body: string;
  /** Non-test source files the commit modified (pre-existing — orientation targets). */
  changedSource: string[];
  changedTests: string[];
  changedDocs: string[];
}

const DOC_RE = /\.(md|mdx)$/i;
const isDoc = (p: string): boolean => DOC_RE.test(p) || /(^|\/)docs?\//i.test(p);

/**
 * Mine candidate changes for the benchmark: descriptive, multi-file feature/fix/
 * refactor commits (squash-merged PRs carry their description in the body). A
 * labeler then authors a realistic prompt + gold labels from each candidate.
 */
export async function mineCandidates(repoDir: string, opts: { n: number }): Promise<Candidate[]> {
  const log = await exec(
    'git',
    ['-C', repoDir, 'log', '--no-merges', '--format=%H', '-n', String(opts.n * 20)],
    { timeoutMs: 30000 },
  );
  const out: Candidate[] = [];
  for (const sha of log.stdout.split('\n').map((s) => s.trim()).filter(Boolean)) {
    if (out.length >= opts.n) break;

    const msg = (
      await exec('git', ['-C', repoDir, 'show', '-s', '--format=%B', sha], { timeoutMs: 10000 })
    ).stdout.trim();
    const subject = msg.split('\n')[0] ?? '';
    if (isBadSubject(subject)) continue;
    const body = msg.split('\n').slice(1).join('\n').trim();

    // descriptiveness gate: a real task is a clear sentence or has an explanatory body
    const subjWords = (cleanSubject(subject).match(/[a-zA-Z]{3,}/g) ?? []).length;
    if (subjWords < 3 && body.length < 40) continue;

    const parent = (
      await exec('git', ['-C', repoDir, 'rev-parse', '--verify', '-q', `${sha}^`], { timeoutMs: 10000 })
    ).stdout.trim();
    if (!parent) continue;

    const ns = await exec('git', ['-C', repoDir, 'show', '--name-status', '--format=', sha], {
      timeoutMs: 15000,
    });
    const changedSource: string[] = [];
    const changedTests: string[] = [];
    const changedDocs: string[] = [];
    for (const line of ns.stdout.split('\n')) {
      if (!line.trim()) continue;
      const cols = line.split('\t');
      const status = cols[0]?.[0] ?? '';
      const file = cols[cols.length - 1] ?? '';
      if (isDoc(file)) {
        changedDocs.push(file);
        continue;
      }
      if (!SOURCE_RE.test(file) || /\.d\.ts$/i.test(file)) continue;
      if (isTestPath(file)) changedTests.push(file);
      else if (status !== 'A') changedSource.push(file); // pre-existing → exists at parent
    }

    if (changedSource.length < 2 || changedSource.length > 5) continue;
    out.push({ sha, parent, subject, body: body.slice(0, 1500), changedSource, changedTests, changedDocs });
  }
  return out;
}

// CLI: print candidates for a repo as JSON (used by the blind labeler).
if (process.argv[1] && process.argv[1].endsWith('mine.ts')) {
  const repoDir = process.argv[2] ?? '.';
  const n = Number(process.argv[3] ?? 8);
  const cands = await mineCandidates(repoDir, { n });
  process.stdout.write(JSON.stringify(cands, null, 2) + '\n');
}
