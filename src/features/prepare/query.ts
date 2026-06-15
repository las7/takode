import type { RepoIndex } from '../../repo/index.js';
import { splitPath } from '../../util/paths.js';

/** Split an identifier or path segment into lowercased word tokens. */
export function splitIdentifier(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2') // camelCase boundary
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2') // ACRONYM|Word boundary
    .split(/[^a-zA-Z0-9]+/)
    .map((s) => s.toLowerCase())
    .filter((s) => s.length > 0);
}

const VERBS = new Set([
  'add', 'create', 'make', 'implement', 'build', 'new', 'update', 'edit', 'modify',
  'change', 'delete', 'remove', 'fix', 'rename', 'refactor', 'list', 'show', 'get', 'set',
]);

const STOPWORDS = new Set([
  ...VERBS,
  'a', 'an', 'the', 'to', 'for', 'of', 'in', 'on', 'with', 'and', 'or', 'flow', 'feature',
  'functionality', 'logic', 'handle', 'ensure', 'also', 'please', 'can', 'you', 'your', 'then',
  'so', 'that', 'this', 'it', 'into', 'from', 'as', 'by', 'use', 'using', 'should', 'when',
  'where', 'its', 'support', 'enable', 'allow', 'across', 'existing', 'new',
]);

export interface QueryModel {
  raw: string;
  actionVerb: string | null;
  /** Domain nouns + morphological variants (deduped). */
  entityTerms: string[];
  /** Entity terms that actually occur in the repo's symbols/paths. */
  groundedTerms: string[];
  /** Candidate symbol names (PascalCase, verb-templated, explicit identifiers). */
  symbolHypotheses: string[];
  /** Candidate path tokens for path matching. */
  pathHypotheses: string[];
  explicitIdentifiers: string[];
}

function pascal(t: string): string {
  return t.length === 0 ? t : t.charAt(0).toUpperCase() + t.slice(1);
}
function plural(t: string): string {
  if (/[^aeiou]y$/.test(t)) return t.slice(0, -1) + 'ies';
  if (/(s|x|z|ch|sh)$/.test(t)) return t + 'es';
  return t + 's';
}
function singular(t: string): string {
  if (/ies$/.test(t)) return t.slice(0, -3) + 'y';
  if (/(ses|xes|zes|ches|shes)$/.test(t)) return t.slice(0, -2);
  if (/[^s]s$/.test(t)) return t.slice(0, -1);
  return t;
}

function templatesFor(verb: string | null): ((e: string) => string)[] {
  const base = [
    (e: string) => e,
    (e: string) => `${e}Modal`,
    (e: string) => `${e}Form`,
    (e: string) => `${e}Service`,
    (e: string) => `${e}Page`,
    (e: string) => `use${e}`,
  ];
  switch (verb) {
    case 'add':
    case 'create':
    case 'make':
    case 'implement':
    case 'build':
    case 'new':
      return [...base, (e) => `create${e}`, (e) => `add${e}`, (e) => `Create${e}`];
    case 'update':
    case 'edit':
    case 'modify':
    case 'change':
      return [...base, (e) => `update${e}`, (e) => `edit${e}`];
    case 'delete':
    case 'remove':
      return [...base, (e) => `delete${e}`, (e) => `remove${e}`];
    case 'list':
    case 'show':
    case 'get':
      return [...base, (e) => `get${e}`, (e) => `list${e}`, (e) => `${e}List`];
    default:
      return base;
  }
}

/** Vocabulary of tokens occurring in the repo's symbol names and path segments. */
export function buildVocabulary(index: RepoIndex): Set<string> {
  const vocab = new Set<string>();
  for (const file of index.allFiles()) {
    for (const seg of splitPath(file.path)) for (const t of splitIdentifier(seg)) vocab.add(t);
    for (const sym of file.symbols) for (const t of splitIdentifier(sym.name)) vocab.add(t);
  }
  return vocab;
}

export function buildQueryModel(task: string, index: RepoIndex): QueryModel {
  const explicitIdentifiers = [...task.matchAll(/[A-Za-z_$][A-Za-z0-9_$]*/g)]
    .map((m) => m[0])
    .filter((w) => /[A-Z]/.test(w.slice(1)) || w.includes('_')); // camelCase / snake_case

  const rawTokens = task
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 0);

  let actionVerb: string | null = null;
  const content: string[] = [];
  for (const tok of rawTokens) {
    if (actionVerb === null && VERBS.has(tok)) {
      actionVerb = tok;
      continue;
    }
    if (!STOPWORDS.has(tok) && tok.length >= 2) content.push(tok);
  }
  const contentUnique = [...new Set(content)];

  const vocab = buildVocabulary(index);
  const groundedTerms = contentUnique.filter((t) => vocab.has(t) || vocab.has(singular(t)));

  // Entity terms: content + singular/plural variants.
  const entityTerms = new Set<string>();
  for (const t of contentUnique) {
    entityTerms.add(t);
    entityTerms.add(singular(t));
    entityTerms.add(plural(t));
  }

  // Main entities for templating: PascalCase singles + adjacent ordered pairs.
  const singles = contentUnique.map((t) => pascal(singular(t)));
  const pairs: string[] = [];
  for (let i = 0; i + 1 < content.length; i++) {
    const a = pascal(singular(content[i] ?? ''));
    const b = pascal(singular(content[i + 1] ?? ''));
    if (a && b) {
      pairs.push(a + b);
      pairs.push(b + a);
    }
  }
  const mainEntities = [...new Set([...pairs, ...singles])];

  const templates = templatesFor(actionVerb);
  const symbolHypotheses = new Set<string>(explicitIdentifiers);
  for (const e of mainEntities) for (const tpl of templates) symbolHypotheses.add(tpl(e));

  const pathHypotheses = new Set<string>();
  for (const t of contentUnique) {
    pathHypotheses.add(t);
    pathHypotheses.add(singular(t));
    pathHypotheses.add(plural(t));
  }
  for (let i = 0; i + 1 < content.length; i++) {
    pathHypotheses.add(`${content[i]}-${content[i + 1]}`);
    pathHypotheses.add(`${content[i]}${content[i + 1]}`);
  }

  return {
    raw: task,
    actionVerb,
    entityTerms: [...entityTerms],
    groundedTerms,
    symbolHypotheses: [...symbolHypotheses],
    pathHypotheses: [...pathHypotheses],
    explicitIdentifiers,
  };
}
