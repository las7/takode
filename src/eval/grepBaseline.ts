import type { RuntimeContext } from '../context/RuntimeContext.js';
import { lexicalSearch } from '../util/rg.js';

// Minimal action/filler stoplist — a human greps the domain nouns, not the verbs.
const ACTION_STOP = new Set([
  'add', 'create', 'make', 'new', 'update', 'edit', 'delete', 'remove', 'fix', 'implement',
  'the', 'and', 'for', 'with', 'flow', 'feature', 'support', 'handling', 'into', 'across',
]);

function plural(t: string): string {
  if (/[^aeiou]y$/.test(t)) return t.slice(0, -1) + 'ies';
  if (/(s|x|z|ch|sh)$/.test(t)) return t + 'es';
  return t + 's';
}
function singular(t: string): string {
  if (/ies$/.test(t)) return t.slice(0, -3) + 'y';
  if (/[^s]s$/.test(t)) return t.slice(0, -1);
  return t;
}

/**
 * The grep baseline: rank files purely by lexical (word-boundary) matches of the
 * task's domain words — i.e., what you'd get by grepping. This is the ablation
 * takode is measured against (the answer to "I could've just used grep").
 */
export async function grepRank(ctx: RuntimeContext, task: string): Promise<string[]> {
  const tokens = task
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !ACTION_STOP.has(t));
  const terms = new Set<string>();
  for (const t of tokens) {
    terms.add(t);
    terms.add(plural(t));
    terms.add(singular(t));
  }
  const hits = await lexicalSearch(
    ctx.root,
    [...terms],
    ctx.index.allFiles().map((f) => f.path),
  );
  return [...hits.values()]
    .sort(
      (a, b) =>
        b.matchedTerms.length - a.matchedTerms.length ||
        b.count - a.count ||
        a.file.localeCompare(b.file),
    )
    .map((h) => h.file);
}
