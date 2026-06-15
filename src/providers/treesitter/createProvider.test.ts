import { describe, it, expect } from 'vitest';
import { treeSitterProviders } from './grammars.js';

const python = treeSitterProviders.find((p) => p.id === 'python');
const go = treeSitterProviders.find((p) => p.id === 'go');

describe('tree-sitter polyglot providers (M1b)', () => {
  it('extracts Python symbols and imports', async () => {
    if (!python) throw new Error('python provider missing');
    const src = [
      'import os',
      'from app.team import helper',
      '',
      'def create_team_invite(team_id):',
      '    return team_id',
      '',
      'class TeamInvite:',
      '    pass',
    ].join('\n');
    const { symbols, imports } = await python.analyze('x.py', src);
    const byName = new Map(symbols.map((s) => [s.name, s]));
    expect(byName.get('create_team_invite')?.kind).toBe('function');
    expect(byName.get('TeamInvite')?.kind).toBe('class');
    expect(imports.map((i) => i.specifier)).toEqual(
      expect.arrayContaining(['os', 'app.team']),
    );
  });

  it('extracts Go symbols with capitalization-based visibility', async () => {
    if (!go) throw new Error('go provider missing');
    const src = [
      'package team',
      'import "fmt"',
      '',
      'func CreateTeamInvite(id string) string { return id }',
      'func internalHelper() {}',
    ].join('\n');
    const { symbols, imports } = await go.analyze('x.go', src);
    const byName = new Map(symbols.map((s) => [s.name, s]));
    expect(byName.get('CreateTeamInvite')?.exported).toBe(true);
    expect(byName.get('internalHelper')?.exported).toBe(false);
    expect(imports.map((i) => i.specifier)).toContain('fmt');
  });
});
