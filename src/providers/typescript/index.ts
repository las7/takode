import type { FileAnalysis, LanguageProvider } from '../../lang/provider.js';
import { analyzeTsFile } from './structural.js';

export const TS_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
] as const;

/**
 * The v0 deep provider. Structural extraction uses the TS compiler API (more
 * accurate than tree-sitter for TS: resolves re-exports, type-only imports, JSX).
 * Semantic capabilities (diagnostics, precise references) are added in M2.
 */
export const typescriptProvider: LanguageProvider = {
  id: 'typescript',
  extensions: TS_EXTENSIONS,
  analyze(filePath: string, source: string): FileAnalysis {
    return analyzeTsFile(filePath, source);
  },
};
