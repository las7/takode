import { createRequire } from 'node:module';
import { Parser, Language, Query } from 'web-tree-sitter';

const require = createRequire(import.meta.url);

let initPromise: Promise<void> | null = null;
function ensureInit(): Promise<void> {
  if (!initPromise) {
    // Resolve the runtime wasm relative to the installed package, not cwd — the
    // built binary runs from the *target* repo, anywhere on disk.
    const runtimeWasm = require.resolve('web-tree-sitter/tree-sitter.wasm');
    initPromise = Parser.init({ locateFile: () => runtimeWasm });
  }
  return initPromise;
}

interface GrammarHandle {
  language: Language;
  parser: Parser;
  queries: Map<string, Query>;
}

const grammars = new Map<string, Promise<GrammarHandle>>();

function getGrammar(wasmPath: string): Promise<GrammarHandle> {
  let handle = grammars.get(wasmPath);
  if (!handle) {
    handle = (async (): Promise<GrammarHandle> => {
      await ensureInit();
      const language = await Language.load(wasmPath);
      const parser = new Parser();
      parser.setLanguage(language);
      return { language, parser, queries: new Map<string, Query>() };
    })();
    grammars.set(wasmPath, handle);
  }
  return handle;
}

export interface Capture {
  name: string;
  text: string;
  /** 1-based line. */
  line: number;
}

/**
 * Parse `source` with the grammar at `wasmPath` and collect captures for each
 * query. Parsers and compiled queries are cached per grammar; trees are freed.
 */
export async function queryCaptures(
  wasmPath: string,
  source: string,
  querySources: string[],
): Promise<Capture[]> {
  const g = await getGrammar(wasmPath);
  const tree = g.parser.parse(source);
  if (!tree) return [];
  try {
    const out: Capture[] = [];
    for (const qsrc of querySources) {
      let q = g.queries.get(qsrc);
      if (!q) {
        q = new Query(g.language, qsrc);
        g.queries.set(qsrc, q);
      }
      for (const c of q.captures(tree.rootNode)) {
        out.push({ name: c.name, text: c.node.text, line: c.node.startPosition.row + 1 });
      }
    }
    return out;
  } finally {
    tree.delete();
  }
}

/** Resolve a grammar wasm bundled by tree-sitter-wasms, cwd-independently. */
export function grammarWasmPath(grammarFile: string): string {
  return require.resolve(`tree-sitter-wasms/out/${grammarFile}`);
}
