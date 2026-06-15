import type { RepoIndex } from '../../repo/index.js';
import type { QueryModel } from './query.js';
import type { RankResult } from './rank.js';

export interface Convention {
  kind: 'existing-similar-feature' | 'placement' | 'naming';
  message: string;
  evidence?: string;
}

const ROLE_PATTERNS: { role: string; re: RegExp }[] = [
  { role: 'routes', re: /(^|\/)(routes|pages|app)(\/|$)/ },
  { role: 'components', re: /(^|\/)components(\/|$)/ },
  { role: 'server logic', re: /(^|\/)(server|api|backend|services?)(\/|$)/ },
  { role: 'hooks', re: /(^|\/)hooks(\/|$)/ },
];

/**
 * Surface project conventions that make the output feel like it understood the
 * repo: an existing similar feature to mirror, where each layer lives, and the
 * local naming pattern. All from structure + sibling analysis — no LLM.
 */
export function detectConventions(
  index: RepoIndex,
  query: QueryModel,
  rank: RankResult,
): Convention[] {
  const out: Convention[] = [];

  // 1. Existing similar feature — a verb-templated symbol already exists → mirror it.
  const verbMatch = rank.symbols.find(
    (s) => s.exported && /^(create|add|update|delete|get|list)[A-Z]/.test(s.name) && s.strength >= 0.7,
  );
  if (verbMatch) {
    out.push({
      kind: 'existing-similar-feature',
      message: `A similar feature already exists: ${verbMatch.name} in ${verbMatch.file} — mirror it rather than inventing a new pattern.`,
      evidence: verbMatch.file,
    });
  }

  // 2. Placement map — where each layer lives.
  for (const { role, re } of ROLE_PATTERNS) {
    const dirs = new Map<string, number>();
    for (const f of index.allFiles()) {
      const seg = roleDir(f.path, re);
      if (seg) dirs.set(seg, (dirs.get(seg) ?? 0) + 1);
    }
    const top = [...dirs.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top) {
      out.push({ kind: 'placement', message: `${role} live under ${top[0]}/`, evidence: top[0] });
    }
  }

  // 3. Naming pattern — from the top ranked file's directory.
  const topFile = rank.files[0];
  if (topFile) {
    const dir = topFile.path.includes('/') ? topFile.path.slice(0, topFile.path.lastIndexOf('/')) : '';
    const siblings = index.allFiles().filter((f) => {
      const fdir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : '';
      return fdir === dir;
    });
    const pascalCount = siblings.filter((f) => /\/[A-Z]/.test('/' + base(f.path))).length;
    const colocated = siblings.some((f) => /\.(test|spec)\./.test(f.path));
    const casing = pascalCount > siblings.length / 2 ? 'PascalCase' : 'kebab/lowercase';
    out.push({
      kind: 'naming',
      message: `Files in ${dir || '.'} use ${casing} names${colocated ? ' with co-located tests' : ''}.`,
      evidence: topFile.path,
    });
  }

  return out;
}

function base(p: string): string {
  return p.slice(p.lastIndexOf('/') + 1);
}

/** The path prefix up to and including the matched role directory. */
function roleDir(p: string, re: RegExp): string | null {
  const m = re.exec(p);
  if (!m) return null;
  const roleName = m[0].replace(/\//g, '');
  const idx = p.indexOf(roleName);
  if (idx < 0) return null;
  return p.slice(0, idx + roleName.length);
}
