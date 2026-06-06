import * as ts from 'typescript';
import path from 'node:path';

export interface TsConfigInfo {
  /** Absolute path to the tsconfig used, if any. */
  configPath: string | undefined;
  /** Parsed compiler options (paths/baseUrl honored), for module resolution. */
  options: ts.CompilerOptions;
  /** Authoritative TS file list per the tsconfig include/exclude. */
  fileNames: string[];
}

/**
 * Locate and parse the nearest tsconfig.json from `root`. Returns sane defaults
 * when none exists so a repo without TS config still indexes.
 */
export function loadTsConfig(root: string): TsConfigInfo {
  const configPath = ts.findConfigFile(root, ts.sys.fileExists, 'tsconfig.json');
  if (!configPath) {
    return { configPath: undefined, options: { allowJs: true }, fileNames: [] };
  }
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(read.config ?? {}, ts.sys, path.dirname(configPath));
  return { configPath, options: parsed.options, fileNames: parsed.fileNames };
}
