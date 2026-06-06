/**
 * Heuristic test-file detection across languages. Covers the dominant JS/TS
 * conventions (`*.test.ts`, `*.spec.tsx`, `__tests__/`, `tests/`) and Python
 * (`test_*.py`, `*_test.py`).
 */
export function isTestFile(relPath: string): boolean {
  const p = relPath.toLowerCase();
  if (/\.(test|spec)\.[mc]?[jt]sx?$/.test(p)) return true;
  if (/(^|\/)(__tests__|__test__|tests?)\//.test(p)) return true;
  if (/(^|\/)test_[^/]+\.py$/.test(p)) return true;
  if (/_test\.py$/.test(p)) return true;
  return false;
}
