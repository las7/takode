import * as ts from 'typescript';
import { loadTsConfig } from './config.js';
import { categorize, severityOf, flattenMessage, type Diag } from './diagnostics.js';

/**
 * The deep TypeScript semantic engine: a persistent LanguageService over the
 * repo's tsconfig file set. Created lazily (the heavy step), supports SCOPED
 * diagnostics (query only the files you care about while the full program
 * provides cross-file types), and incremental invalidation after edits.
 */
export class TsService {
  private service: ts.LanguageService | undefined;
  private readonly versions = new Map<string, number>();
  private readonly overlays = new Map<string, string>();

  private constructor(
    readonly root: string,
    private fileNames: string[],
    private readonly options: ts.CompilerOptions,
    readonly configPath: string | undefined,
  ) {}

  static create(root: string): TsService {
    const cfg = loadTsConfig(root);
    return new TsService(root, cfg.fileNames, cfg.options, cfg.configPath);
  }

  /** True when a tsconfig + files were found (otherwise diagnostics are unavailable). */
  get available(): boolean {
    return this.fileNames.length > 0;
  }

  private buildHost(): ts.LanguageServiceHost {
    return {
      getScriptFileNames: () => this.fileNames,
      getScriptVersion: (f) => String(this.versions.get(f) ?? 0),
      getScriptSnapshot: (f) => {
        const overlay = this.overlays.get(f);
        if (overlay !== undefined) return ts.ScriptSnapshot.fromString(overlay);
        const text = ts.sys.readFile(f);
        return text !== undefined ? ts.ScriptSnapshot.fromString(text) : undefined;
      },
      getCurrentDirectory: () => this.root,
      getCompilationSettings: () => this.options,
      getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
      fileExists: ts.sys.fileExists,
      readFile: ts.sys.readFile,
      readDirectory: ts.sys.readDirectory,
      directoryExists: ts.sys.directoryExists,
      getDirectories: ts.sys.getDirectories,
    };
  }

  private ensure(): ts.LanguageService {
    if (!this.service) {
      this.service = ts.createLanguageService(this.buildHost(), ts.createDocumentRegistry());
    }
    return this.service;
  }

  /** Bump versions so the next query re-reads these files from disk. */
  invalidate(absFiles: string[]): void {
    for (const f of absFiles) this.versions.set(f, (this.versions.get(f) ?? 0) + 1);
  }

  /** Add files not yet in the program (e.g. newly created), rebuilding if needed. */
  ensureFiles(absFiles: string[]): void {
    const present = new Set(this.fileNames);
    let added = false;
    for (const f of absFiles) {
      if (!present.has(f)) {
        this.fileNames.push(f);
        added = true;
      }
    }
    if (added) this.service = undefined; // force rebuild with the expanded file set
  }

  /** Provide in-memory content for a file (e.g. unsaved working-tree edits). */
  setOverlay(absFile: string, content: string): void {
    this.overlays.set(absFile, content);
    this.invalidate([absFile]);
  }

  clearOverlay(absFile: string): void {
    if (this.overlays.delete(absFile)) this.invalidate([absFile]);
  }

  /** Absolute paths of all files in the tsconfig program. */
  allFileNames(): string[] {
    return this.fileNames;
  }

  /** Full-program diagnostics (heavy; used to capture a baseline at init). */
  getAllDiagnostics(): Diag[] {
    return this.getDiagnostics(this.fileNames);
  }

  /**
   * Files (absolute) that reference a top-level symbol declared in `absFile`, with
   * per-file reference counts. Uses the LanguageService — precise (handles aliased
   * imports, re-exports, same-name disambiguation) where grep is not.
   */
  findReferences(absFile: string, symbolName: string): { file: string; count: number }[] {
    if (!this.available) return [];
    const svc = this.ensure();
    const sf = svc.getProgram()?.getSourceFile(absFile);
    if (!sf) return [];
    const pos = declNamePos(sf, symbolName);
    if (pos === undefined) return [];
    let refs: readonly ts.ReferenceEntry[] | undefined;
    try {
      refs = svc.getReferencesAtPosition(absFile, pos);
    } catch {
      return [];
    }
    const byFile = new Map<string, number>();
    for (const r of refs ?? []) {
      if (r.fileName.includes('/node_modules/')) continue;
      byFile.set(r.fileName, (byFile.get(r.fileName) ?? 0) + 1);
    }
    return [...byFile].map(([file, count]) => ({ file, count }));
  }

  /** Diagnostics for a scoped set of absolute file paths. */
  getDiagnostics(absFiles: string[]): Diag[] {
    if (!this.available) return [];
    const svc = this.ensure();
    const program = svc.getProgram();
    if (!program) return [];
    const out: Diag[] = [];
    for (const file of absFiles) {
      if (!program.getSourceFile(file)) continue;
      for (const d of svc.getSyntacticDiagnostics(file)) out.push(toDiag(d, true));
      for (const d of svc.getSemanticDiagnostics(file)) out.push(toDiag(d, false));
    }
    return out;
  }
}

/** Position of a top-level declaration's name identifier, for reference lookup. */
function declNamePos(sf: ts.SourceFile, name: string): number | undefined {
  let pos: number | undefined;
  sf.forEachChild((node) => {
    if (pos !== undefined) return;
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isClassDeclaration(node) ||
        ts.isInterfaceDeclaration(node) ||
        ts.isTypeAliasDeclaration(node) ||
        ts.isEnumDeclaration(node)) &&
      node.name?.text === name
    ) {
      pos = node.name.getStart(sf);
    } else if (ts.isVariableStatement(node)) {
      for (const d of node.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && d.name.text === name) pos = d.name.getStart(sf);
      }
    }
  });
  return pos;
}

function toDiag(d: ts.Diagnostic, isSyntactic: boolean): Diag {
  let line = 0;
  let character = 0;
  if (d.file && d.start !== undefined) {
    const lc = d.file.getLineAndCharacterOfPosition(d.start);
    line = lc.line + 1;
    character = lc.character + 1;
  }
  return {
    file: d.file?.fileName ?? '',
    code: d.code,
    category: categorize(d.code, isSyntactic),
    severity: severityOf(d.category),
    message: flattenMessage(d.messageText),
    line,
    character,
  };
}
