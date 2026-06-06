import * as ts from 'typescript';

export type TsResolver = (specifier: string, containingFile: string) => string | undefined;

/**
 * Build a module resolver honoring the repo's tsconfig (paths/baseUrl). Returns an
 * absolute resolved file path, or undefined for unresolved / node_modules targets
 * (which are not part of the repo graph).
 */
export function createTsResolver(options: ts.CompilerOptions): TsResolver {
  const cache = ts.createModuleResolutionCache(process.cwd(), (s) => s, options);
  return (specifier, containingFile) => {
    const res = ts.resolveModuleName(specifier, containingFile, options, ts.sys, cache);
    const file = res.resolvedModule?.resolvedFileName;
    if (!file || file.includes('/node_modules/')) return undefined;
    return file;
  };
}
