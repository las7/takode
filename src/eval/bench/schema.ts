/**
 * Hand/agent-labeled realistic-prompt benchmark. Unlike commit-replay (terse
 * subject → changed files), each item is a *descriptive* agent prompt authored from
 * a real change's intent, with ground truth split into files you must EDIT vs files
 * that are useful CONTEXT. Labels are anchored to a real commit's diff (external
 * truth) and authored blind to takode. Committed so humans can review/edit.
 */

export type TaskType = 'feature' | 'bugfix' | 'refactor' | 'test' | 'docs';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type RepoShape = 'single-package' | 'monorepo';
export type PromptStyle = 'descriptive' | 'literal-token' | 'vague';

export interface GoldFiles {
  /** Files the change must edit (the PR's non-test source files). Repo-relative posix. */
  must_include: string[];
  /** Files an agent should read but not necessarily edit (tests, docs, types, adjacent patterns). */
  useful_context: string[];
  /** Plausible-but-wrong distractors (siblings not touched) — for precision. */
  not_expected: string[];
}

export interface BenchItem {
  repo: string;
  /** Pre-change state to evaluate at (parent of source_commit). */
  base_commit: string;
  /** The real commit the task was derived from (provenance). */
  source_commit: string;
  /** A realistic, descriptive agent prompt (no file paths). */
  prompt: string;
  gold_files: GoldFiles;
  task_type: TaskType;
  difficulty: Difficulty;
  repo_shape: RepoShape;
  prompt_style: PromptStyle;
}

export interface Benchmark {
  description: string;
  items: BenchItem[];
}
