import * as ts from 'typescript';

/** Human-facing buckets for TS diagnostic codes, surfaced to the agent. */
export type DiagCategory =
  | 'type-mismatch'
  | 'missing-property'
  | 'argument'
  | 'missing-import'
  | 'unused'
  | 'syntax'
  | 'other';

export type DiagSeverity = 'error' | 'warning' | 'suggestion' | 'message';

export interface Diag {
  /** Absolute file path (callers map to repo-relative for output). */
  file: string;
  code: number;
  category: DiagCategory;
  severity: DiagSeverity;
  message: string;
  /** 1-based line. */
  line: number;
  /** 1-based column. */
  character: number;
}

// The codes agents hit most on multi-file changes. Mapped to plain-language buckets.
const CATEGORY_BY_CODE: Record<number, DiagCategory> = {
  2322: 'type-mismatch', // Type X is not assignable to type Y
  2769: 'type-mismatch', // No overload matches this call
  2367: 'type-mismatch', // Condition always true/false
  2345: 'argument', // Argument of type X not assignable to parameter Y
  2554: 'argument', // Expected N arguments but got M
  2557: 'argument', // Expected at least N arguments
  2741: 'missing-property', // Property X missing in type Y
  2739: 'missing-property', // Type X missing properties from Y
  2339: 'missing-property', // Property X does not exist on type Y
  2551: 'missing-property', // Property X does not exist (did you mean Y)
  2307: 'missing-import', // Cannot find module
  2304: 'missing-import', // Cannot find name
  2305: 'missing-import', // Module has no exported member
  6133: 'unused', // declared but never used
  6196: 'unused', // declared but never read
};

export function categorize(code: number, isSyntactic: boolean): DiagCategory {
  if (isSyntactic) return 'syntax';
  return CATEGORY_BY_CODE[code] ?? 'other';
}

export function severityOf(category: ts.DiagnosticCategory): DiagSeverity {
  switch (category) {
    case ts.DiagnosticCategory.Error:
      return 'error';
    case ts.DiagnosticCategory.Warning:
      return 'warning';
    case ts.DiagnosticCategory.Suggestion:
      return 'suggestion';
    default:
      return 'message';
  }
}

export function flattenMessage(messageText: string | ts.DiagnosticMessageChain): string {
  return ts.flattenDiagnosticMessageText(messageText, '\n');
}
