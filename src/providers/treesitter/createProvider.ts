import type {
  CodeSymbol,
  FileAnalysis,
  ImportRef,
  LanguageProvider,
  SymbolKind,
} from '../../lang/provider.js';
import { queryCaptures, grammarWasmPath } from '../../lang/treesitter.js';

export interface TreeSitterSpec {
  id: string;
  extensions: string[];
  /** wasm filename within tree-sitter-wasms/out, e.g. "tree-sitter-python.wasm". */
  grammarFile: string;
  /** Query whose capture names are SymbolKind values; captured node text = symbol name. */
  symbolQuery: string;
  /** Query whose `@import` captures are module specifiers. */
  importQuery: string;
  /** Visibility model: every top-level decl is public, or public iff Capitalized (Go). */
  exported: 'always' | 'capitalized';
}

const KINDS = new Set<SymbolKind>([
  'function',
  'class',
  'interface',
  'type',
  'enum',
  'variable',
  'component',
  'hook',
  'method',
  'unknown',
]);

function toKind(captureName: string): SymbolKind {
  return KINDS.has(captureName as SymbolKind) ? (captureName as SymbolKind) : 'unknown';
}

function stripQuotes(s: string): string {
  return s.replace(/^['"`]+|['"`]+$/g, '');
}

/**
 * Build a structural-only LanguageProvider backed by a tree-sitter grammar. This
 * is the cross-language spine: any language with a grammar + two queries becomes a
 * drop-in provider. Semantic depth (diagnostics) is added later per-language.
 */
export function createTreeSitterProvider(spec: TreeSitterSpec): LanguageProvider {
  let wasmPath: string | undefined;
  return {
    id: spec.id,
    extensions: spec.extensions,
    async analyze(_filePath: string, source: string): Promise<FileAnalysis> {
      wasmPath ??= grammarWasmPath(spec.grammarFile);
      const caps = await queryCaptures(wasmPath, source, [spec.symbolQuery, spec.importQuery]);
      const symbols: CodeSymbol[] = [];
      const imports: ImportRef[] = [];
      for (const c of caps) {
        if (c.name === 'import') {
          imports.push({ specifier: stripQuotes(c.text), line: c.line, names: [] });
        } else {
          symbols.push({
            name: c.text,
            kind: toKind(c.name),
            line: c.line,
            exported: spec.exported === 'always' ? true : /^[A-Z]/.test(c.text),
          });
        }
      }
      return { symbols, imports };
    },
  };
}
