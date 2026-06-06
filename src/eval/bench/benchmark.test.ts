import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Benchmark } from './schema.js';

const bench = JSON.parse(
  readFileSync(fileURLToPath(new URL('./benchmark.json', import.meta.url)), 'utf8'),
) as Benchmark;

const TASK = new Set(['feature', 'bugfix', 'refactor', 'test', 'docs']);
const STYLE = new Set(['descriptive', 'literal-token', 'vague']);
const SHAPE = new Set(['single-package', 'monorepo']);

describe('realistic-prompt benchmark integrity', () => {
  it('has a substantial, well-formed item set', () => {
    expect(bench.items.length).toBeGreaterThanOrEqual(30);
    for (const it of bench.items) {
      expect(it.prompt.length).toBeGreaterThan(8);
      expect(it.gold_files.must_include.length).toBeGreaterThan(0);
      expect(it.base_commit.length).toBeGreaterThanOrEqual(7);
      expect(TASK.has(it.task_type)).toBe(true);
      expect(STYLE.has(it.prompt_style)).toBe(true);
      expect(SHAPE.has(it.repo_shape)).toBe(true);
    }
  });

  it('never leaks a gold file path into the prompt', () => {
    for (const it of bench.items) {
      const p = it.prompt.toLowerCase();
      for (const f of it.gold_files.must_include) {
        expect(p.includes(f.toLowerCase()), `${it.source_commit} leaks ${f}`).toBe(false);
      }
    }
  });

  it('covers multiple prompt styles and repo shapes', () => {
    const styles = new Set(bench.items.map((i) => i.prompt_style));
    const shapes = new Set(bench.items.map((i) => i.repo_shape));
    expect(styles.size).toBeGreaterThanOrEqual(2);
    expect(shapes.size).toBe(2); // both single-package and monorepo represented
  });
});
