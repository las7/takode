/**
 * The polyglot seam.
 *
 * A `LanguageProvider` encapsulates everything language-specific. Its STRUCTURAL
 * methods (`extractSymbols` / `extractImports`) feed the cross-language repo map
 * and `prepare_task`, and are cheap (per-file parse, no project graph). SEMANTIC
 * capabilities (type diagnostics, precise references) are optional and added by
 * deeper providers — in v0 only the TypeScript provider implements them (M2).
 *
 * Structural extraction is backed by the TS compiler API for TypeScript and by
 * tree-sitter for every other language; both satisfy this one interface, so a new
 * language is a drop-in, not a rearchitect.
 */

export type SymbolKind =
  | 'function'
  | 'class'
  | 'interface'
  | 'type'
  | 'enum'
  | 'variable'
  | 'component' // PascalCase value that looks like a UI component
  | 'hook' // useXxx
  | 'method'
  | 'unknown';

export interface CodeSymbol {
  name: string;
  kind: SymbolKind;
  /** 1-based line of the declaration. */
  line: number;
  /** True if the symbol is exported from its module. */
  exported: boolean;
}

export interface ImportRef {
  /** Raw module specifier exactly as written, e.g. "./invites" or "@/server/team". */
  specifier: string;
  /** 1-based line of the import. */
  line: number;
  /** Named bindings imported, if statically known (may be empty). */
  names: string[];
  /** True for type-only imports (`import type`), when known. */
  typeOnly?: boolean;
}

export interface FileAnalysis {
  symbols: CodeSymbol[];
  imports: ImportRef[];
}

export interface LanguageProvider {
  /** Stable id, e.g. "typescript", "python". */
  readonly id: string;
  /** File extensions this provider owns, lowercased incl. dot. */
  readonly extensions: readonly string[];

  /**
   * Structural analysis of a single file: its top-level symbols and import
   * statements, from one parse. Cheap and side-effect-free — no project graph,
   * no type checker.
   */
  analyze(filePath: string, source: string): FileAnalysis | Promise<FileAnalysis>;
}
