/**
 * Schema for the live A/B evaluation (Phase B): the same agent, same repo, same
 * task, run WITH and WITHOUT takode, recording the drag metrics from the success
 * bar. Live runs are operator-driven (they need an agent CLI + credentials); this
 * harness defines the data and aggregates recorded results into the metrics table.
 */

export type Arm = 'without' | 'with';

export interface ABTask {
  id: string;
  prompt: string;
  repo: string;
  notes?: string;
}

export interface RunMetrics {
  taskId: string;
  /** e.g. "claude-code", "codex". */
  agent: string;
  arm: Arm;
  /** Did the task end in a correct, accepted patch? */
  success: boolean;
  /** Number of validate→edit cycles. */
  validationLoops: number;
  /** Failed typecheck/lint/test runs. */
  failedChecks: number;
  filesRead: number;
  /** Files edited that did not need to change. */
  irrelevantEdits: number;
  missedCallSites: number;
  humanCorrections: number;
  /** Tool calls until a valid patch. */
  toolCalls: number;
}

export interface ABResults {
  /** Free-text provenance so a reader knows where these numbers came from. */
  source: string;
  tasks: ABTask[];
  runs: RunMetrics[];
}
