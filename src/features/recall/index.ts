import type { RuntimeContext } from '../../context/RuntimeContext.js';
import { loadHistory } from '../../repo/history.js';

export interface SimilarChange {
  sha: string;
  subject: string;
  score: number;
  matched: string[];
  files: string[];
}
export interface SuggestedFile {
  path: string;
  /** Summed similarity weight of the past changes that touched it. */
  weight: number;
  commits: number;
}
export interface RecallResult {
  task: string;
  similarChanges: SimilarChange[];
  suggestedFiles: SuggestedFile[];
  lowConfidence: boolean;
  summary: string;
}

const STOP = new Set([
  'add', 'create', 'make', 'new', 'update', 'edit', 'fix', 'remove', 'delete', 'implement',
  'refactor', 'support', 'the', 'and', 'for', 'with', 'into', 'across', 'a', 'an', 'to', 'of',
  'in', 'on', 'so', 'that', 'this', 'it', 'is', 'be', 'we', 'our', 'use', 'using', 'feature',
  'flow', 'allow', 'enable', 'change', 'handle',
]);

function tokenize(s: string): string[] {
  return [
    ...new Set(
      s
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3 && !STOP.has(t)),
    ),
  ];
}

/**
 * Institutional memory: surface the past changes most similar to a task (IDF-weighted
 * token overlap of the commit messages) and the files they touched, so the agent can
 * mirror real precedent. The repo's own history makes orientation smarter — something
 * a stateless grep/LSP and a fresh agent can't provide.
 */
export async function recall(ctx: RuntimeContext, task: string): Promise<RecallResult> {
  const history = await loadHistory(ctx.root, 500);
  if (history.length === 0) {
    return { task, similarChanges: [], suggestedFiles: [], lowConfidence: true, summary: 'No commit history available.' };
  }

  const taskTokens = new Set(tokenize(task));
  const df = new Map<string, number>();
  for (const c of history) for (const t of new Set(tokenize(`${c.subject} ${c.body}`))) df.set(t, (df.get(t) ?? 0) + 1);
  const N = history.length;
  const idf = (t: string): number => Math.log((N + 1) / ((df.get(t) ?? 0) + 1));

  const scored = history
    .map((c) => {
      const ct = new Set(tokenize(`${c.subject} ${c.body}`));
      let s = 0;
      const matched: string[] = [];
      for (const t of taskTokens) {
        if (ct.has(t)) {
          s += idf(t);
          matched.push(t);
        }
      }
      return { c, s, matched };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);

  const top = scored.slice(0, 5);
  const fileW = new Map<string, { weight: number; commits: number }>();
  for (const { c, s } of top) {
    for (const f of c.files) {
      const slot = fileW.get(f) ?? { weight: 0, commits: 0 };
      slot.weight += s;
      slot.commits += 1;
      fileW.set(f, slot);
    }
  }
  const suggestedFiles: SuggestedFile[] = [...fileW.entries()]
    .map(([path, v]) => ({ path, weight: v.weight, commits: v.commits }))
    .sort((a, b) => b.weight - a.weight || b.commits - a.commits || a.path.localeCompare(b.path))
    .slice(0, 8);

  const lowConfidence = top.length === 0 || (top[0]?.s ?? 0) < 1;
  return {
    task,
    similarChanges: top.map((x) => ({
      sha: x.c.sha.slice(0, 8),
      subject: x.c.subject.slice(0, 100),
      score: Number(x.s.toFixed(2)),
      matched: x.matched,
      files: x.c.files,
    })),
    suggestedFiles,
    lowConfidence,
    summary: lowConfidence
      ? `No strongly similar past changes for "${task}".`
      : `${top.length} similar past change(s); ${suggestedFiles.length} files recur — mirror them.`,
  };
}
