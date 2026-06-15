import { exec } from '../util/exec.js';

export type ChangeStatus = 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked' | 'unknown';

export interface ChangedFile {
  /** Repo-relative posix path (git already emits posix). */
  path: string;
  status: ChangeStatus;
  /** Original path for renames. */
  from?: string;
}

export interface LineRange {
  /** 1-based, inclusive, on the new-file side. */
  start: number;
  end: number;
}

export class GitService {
  constructor(readonly root: string) {}

  private async git(args: string[]): Promise<string> {
    const res = await exec('git', args, { cwd: this.root, timeoutMs: 15000 });
    return res.code === 0 ? res.stdout : '';
  }

  async isRepo(): Promise<boolean> {
    const res = await exec('git', ['rev-parse', '--is-inside-work-tree'], {
      cwd: this.root,
      timeoutMs: 15000,
    });
    return res.code === 0 && res.stdout.trim() === 'true';
  }

  /** Working-tree + staged changes vs HEAD (untracked included). */
  async changedFiles(): Promise<ChangedFile[]> {
    const out = await this.git(['status', '--porcelain=v1', '-z', '--untracked-files=all']);
    return parsePorcelainZ(out);
  }

  /** Changed line ranges (new-file side) for a tracked file, vs HEAD. */
  async changedLineRanges(relPath: string): Promise<LineRange[]> {
    const out = await this.git(['diff', '-U0', 'HEAD', '--', relPath]);
    return parseUnifiedRanges(out);
  }
}

function mapStatus(x: string, y: string): ChangeStatus {
  if (x === '?' || y === '?') return 'untracked';
  if (x === 'R' || y === 'R') return 'renamed';
  if (x === 'A' || y === 'A') return 'added';
  if (x === 'D' || y === 'D') return 'deleted';
  if (x === 'M' || y === 'M') return 'modified';
  return 'unknown';
}

/** Parse `git status --porcelain=v1 -z`. Rename/copy entries consume two fields. */
export function parsePorcelainZ(out: string): ChangedFile[] {
  const parts = out.split('\0');
  const files: ChangedFile[] = [];
  for (let i = 0; i < parts.length; i++) {
    const tok = parts[i];
    if (!tok) continue;
    const x = tok[0] ?? ' ';
    const y = tok[1] ?? ' ';
    const path = tok.slice(3);
    if (x === 'R' || x === 'C') {
      const from = parts[i + 1];
      files.push({ path, status: 'renamed', from });
      i += 1; // skip the original-path field
    } else {
      files.push({ path, status: mapStatus(x, y) });
    }
  }
  return files;
}

/** Extract new-side line ranges from a unified diff's `@@` hunk headers. */
export function parseUnifiedRanges(diff: string): LineRange[] {
  const ranges: LineRange[] = [];
  const re = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(diff)) !== null) {
    const startStr = m[1];
    if (startStr === undefined) continue;
    const start = Number(startStr);
    const count = m[2] === undefined ? 1 : Number(m[2]);
    ranges.push(count === 0 ? { start, end: start } : { start, end: start + count - 1 });
  }
  return ranges;
}
