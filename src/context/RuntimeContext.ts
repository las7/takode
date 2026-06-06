import path from 'node:path';
import { RepoIndex } from '../repo/index.js';
import { TsService } from '../providers/typescript/service.js';
import { GitService } from '../git/git.js';
import { BaselineStore } from '../baseline/store.js';
import { detectWorkspace, type Workspace } from '../repo/workspace.js';

/**
 * The dependency-injected spine shared by every tool. Built once per server.
 * The repo index is built at construction; the TS Program inside `ts` stays lazy
 * (created on the first diagnostics query).
 */
export interface RuntimeContext {
  root: string;
  index: RepoIndex;
  ts: TsService;
  git: GitService;
  baseline: BaselineStore;
  workspace: Workspace;
}

/** Resolve the repo root: explicit arg → CLAUDE_PROJECT_DIR → cwd. */
export function resolveRoot(explicit?: string): string {
  if (explicit) return path.resolve(explicit);
  const fromEnv = process.env.CLAUDE_PROJECT_DIR;
  return fromEnv ? path.resolve(fromEnv) : process.cwd();
}

export async function buildContext(explicitRoot?: string): Promise<RuntimeContext> {
  const root = resolveRoot(explicitRoot);
  const index = await RepoIndex.build(root);
  return {
    root,
    index,
    ts: TsService.create(root),
    git: new GitService(root),
    baseline: await BaselineStore.load(root),
    workspace: await detectWorkspace(root),
  };
}
