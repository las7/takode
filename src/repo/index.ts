import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { CodeSymbol, ImportRef } from '../lang/provider.js';
import { LanguageRegistry } from '../lang/registry.js';
import { typescriptProvider } from '../providers/typescript/index.js';
import { treeSitterProviders } from '../providers/treesitter/grammars.js';
import { loadTsConfig } from '../providers/typescript/config.js';
import { createTsResolver } from '../providers/typescript/resolve.js';
import { walkSourceFiles } from './scanner.js';
import { isTestFile } from './tests.js';
import { loadPackageScripts, type ScriptInfo, type ScriptKind } from './scripts.js';
import { relPosix } from '../util/paths.js';

export interface RepoFile {
  /** Repo-relative posix path. */
  path: string;
  /** Provider id, e.g. "typescript". */
  lang: string;
  isTest: boolean;
  symbols: CodeSymbol[];
  imports: ImportRef[];
  /** Repo-relative posix paths of imports that resolve to indexed files. */
  resolvedImports: string[];
}

/** Build the default registry: TS (deep) + tree-sitter structural providers. */
export function defaultRegistry(): LanguageRegistry {
  const registry = new LanguageRegistry().register(typescriptProvider);
  for (const provider of treeSitterProviders) registry.register(provider);
  return registry;
}

/**
 * The in-memory repo map: files, symbols, imports, the import graph, test files,
 * and package.json scripts. Built once; language-agnostic via the provider seam.
 */
export class RepoIndex {
  private constructor(
    readonly root: string,
    private readonly filesByPath: Map<string, RepoFile>,
    private readonly importers: Map<string, Set<string>>,
    readonly scripts: ScriptInfo[],
    readonly tsConfigPath: string | undefined,
  ) {}

  static async build(root: string, registry: LanguageRegistry = defaultRegistry()): Promise<RepoIndex> {
    const tsconfig = loadTsConfig(root);
    const resolver = createTsResolver(tsconfig.options);
    const known = new Set(registry.knownExtensions());
    const absFiles = await walkSourceFiles(root, (ext) => known.has(ext));

    const filesByPath = new Map<string, RepoFile>();
    for (const abs of absFiles) {
      const provider = registry.providerForFile(abs);
      if (!provider) continue;
      let source: string;
      try {
        source = await fs.readFile(abs, 'utf8');
      } catch {
        continue;
      }
      const analysis = await provider.analyze(abs, source);
      const rel = relPosix(root, abs);
      filesByPath.set(rel, {
        path: rel,
        lang: provider.id,
        isTest: isTestFile(rel),
        symbols: analysis.symbols,
        imports: analysis.imports,
        resolvedImports: [],
      });
    }

    // Resolve imports to repo files + invert into an importer graph.
    // M1: only TypeScript resolves to graph edges (other languages get structural
    // symbols/imports but not resolved cross-file edges yet).
    const importers = new Map<string, Set<string>>();
    for (const [rel, file] of filesByPath) {
      if (file.lang !== 'typescript') continue;
      const abs = path.join(root, rel);
      const resolved = new Set<string>();
      for (const imp of file.imports) {
        const target = resolver(imp.specifier, abs);
        if (!target) continue;
        const targetRel = relPosix(root, target);
        if (!filesByPath.has(targetRel)) continue;
        resolved.add(targetRel);
        let set = importers.get(targetRel);
        if (!set) {
          set = new Set<string>();
          importers.set(targetRel, set);
        }
        set.add(rel);
      }
      file.resolvedImports = [...resolved];
    }

    const scripts = await loadPackageScripts(root);
    return new RepoIndex(root, filesByPath, importers, scripts, tsconfig.configPath);
  }

  file(p: string): RepoFile | undefined {
    return this.filesByPath.get(p);
  }
  allFiles(): RepoFile[] {
    return [...this.filesByPath.values()];
  }
  testFiles(): RepoFile[] {
    return this.allFiles().filter((f) => f.isTest);
  }
  importersOf(p: string): string[] {
    return [...(this.importers.get(p) ?? [])];
  }
  scriptsByKind(kind: ScriptKind): ScriptInfo[] {
    return this.scripts.filter((s) => s.kind === kind);
  }

  /** Debug/inspection view (used by `takode index --json`). */
  toJSON(): unknown {
    return {
      root: this.root,
      tsConfigPath: this.tsConfigPath,
      fileCount: this.filesByPath.size,
      testCount: this.testFiles().length,
      scripts: this.scripts,
      files: this.allFiles().map((f) => ({
        path: f.path,
        lang: f.lang,
        isTest: f.isTest,
        symbols: f.symbols,
        imports: f.imports.map((i) => i.specifier),
        resolvedImports: f.resolvedImports,
        importers: this.importersOf(f.path),
      })),
    };
  }
}
