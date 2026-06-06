import { describe, it, expect } from 'vitest';
import { cleanSubject, isBadSubject, isTestPath, SOURCE_RE } from './cases.js';

describe('repo replay case derivation (M7b real-repo eval)', () => {
  it('strips conventional prefixes and issue refs from the task', () => {
    expect(cleanSubject('feat(team): add invite flow (#1234)')).toBe('add invite flow');
    expect(cleanSubject('fix: handle null session #99')).toBe('handle null session');
    expect(cleanSubject('Add organization-level team invites')).toBe(
      'Add organization-level team invites',
    );
  });

  it('rejects release/merge/dep-bump/short subjects', () => {
    expect(isBadSubject('Merge pull request #1 from x')).toBe(true);
    expect(isBadSubject('v1.2.3')).toBe(true);
    expect(isBadSubject('chore(deps): bump zod')).toBe(true);
    expect(isBadSubject('fix bug')).toBe(true); // too short
    expect(isBadSubject('add team invite flow with role checks')).toBe(false);
  });

  it('classifies source and test paths', () => {
    expect(SOURCE_RE.test('src/server/team/invites.ts')).toBe(true);
    expect(SOURCE_RE.test('README.md')).toBe(false);
    expect(isTestPath('src/team/invites.test.ts')).toBe(true);
    expect(isTestPath('packages/core/__tests__/x.ts')).toBe(true);
    expect(isTestPath('src/team/invites.ts')).toBe(false);
  });
});
