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
  const ts = TsService.create(root);
  // Make the program REPO-COMPLETE, not limited to the build tsconfig's `include`
  // (which often excludes tests). Otherwise references (impact_of) miss test call
  // sites and the diagnostics baseline (inspect_change) doesn't cover tests — which
  // made pre-existing test errors look "new". One program over all indexed TS files
  // keeps references, diagnostics, and the baseline consistent.
  ts.ensureFiles(
    index
      .allFiles()
      .filter((f) => f.lang === 'typescript')
      .map((f) => path.join(root, f.path)),
  );
  return {
    root,
    index,
    ts,
    git: new GitService(root),
    baseline: await BaselineStore.load(root),
    workspace: await detectWorkspace(root),
  };
}
