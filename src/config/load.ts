import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { RepoIndex } from '../repo/index.js';

const CONFIG_FILE = 'takode.config.json';

/**
 * Optional, committed, team-authoritative overrides. takode works zero-config; this
 * file lets a team pin the canonical commands, flag important files, and map areas
 * to tests. Inference fills any gaps. (Consumed more deeply by prepare_task in M7.)
 */
export interface TakodeConfig {
  include?: string[];
  exclude?: string[];
  authoritativeCommands?: { typecheck?: string; test?: string; lint?: string };
  importantFiles?: string[];
  testAreaMap?: Record<string, string[]>;
  weights?: Record<string, number>;
}

export async function loadConfig(root: string): Promise<TakodeConfig> {
  try {
    const raw = await fs.readFile(path.join(root, CONFIG_FILE), 'utf8');
    return JSON.parse(raw) as TakodeConfig;
  } catch {
    return {};
  }
}

/**
 * Write a scaffold config seeded from detected scripts, if none exists.
 * Returns the path written, or null if a config was already present.
 */
export async function writeScaffoldConfig(root: string, index: RepoIndex): Promise<string | null> {
  const file = path.join(root, CONFIG_FILE);
  try {
    await fs.access(file);
    return null; // already exists — never clobber a team's config
  } catch {
    // not present — write the scaffold
  }
  const scaffold: TakodeConfig = {
    authoritativeCommands: {
      typecheck: index.scriptsByKind('typecheck')[0]?.name,
      test: index.scriptsByKind('test')[0]?.name,
      lint: index.scriptsByKind('lint')[0]?.name,
    },
    importantFiles: [],
    testAreaMap: {},
  };
  await fs.writeFile(file, JSON.stringify(scaffold, null, 2) + '\n');
  return file;
}
