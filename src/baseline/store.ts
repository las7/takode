import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Diag } from '../providers/typescript/diagnostics.js';
import { relPosix } from '../util/paths.js';

const BASELINE_DIR = '.takode';
const BASELINE_FILE = 'baseline.json';

/**
 * Stable fingerprint for a diagnostic: file + code + message, deliberately
 * EXCLUDING line/column so that inserting or removing unrelated lines doesn't
 * make a pre-existing diagnostic look "new".
 */
export function diagFingerprint(root: string, d: Diag): string {
  const rel = d.file ? relPosix(root, d.file) : '';
  return crypto.createHash('sha1').update(`${rel}|${d.code}|${d.message.trim()}`).digest('hex');
}

interface BaselineData {
  createdAt: string;
  count: number;
  fingerprints: string[];
}

/**
 * The known-good diagnostics snapshot. `inspect_change` reports only diagnostics
 * NOT in this set, so agents chase what they broke, not pre-existing debt.
 */
export class BaselineStore {
  private readonly set: Set<string>;

  private constructor(
    readonly root: string,
    fingerprints: string[],
    readonly exists: boolean,
  ) {
    this.set = new Set(fingerprints);
  }

  static async load(root: string): Promise<BaselineStore> {
    try {
      const raw = await fs.readFile(path.join(root, BASELINE_DIR, BASELINE_FILE), 'utf8');
      const data = JSON.parse(raw) as BaselineData;
      return new BaselineStore(root, data.fingerprints ?? [], true);
    } catch {
      return new BaselineStore(root, [], false);
    }
  }

  get size(): number {
    return this.set.size;
  }

  has(d: Diag): boolean {
    return this.set.has(diagFingerprint(this.root, d));
  }

  /** Diagnostics not present in the baseline (newly introduced). */
  filterNew(diags: Diag[]): Diag[] {
    return diags.filter((d) => !this.has(d));
  }

  /** Persist a fresh baseline from the given diagnostics. */
  async save(diags: Diag[]): Promise<void> {
    const fingerprints = [...new Set(diags.map((d) => diagFingerprint(this.root, d)))];
    this.set.clear();
    for (const f of fingerprints) this.set.add(f);
    const dir = path.join(this.root, BASELINE_DIR);
    await fs.mkdir(dir, { recursive: true });
    const data: BaselineData = {
      createdAt: new Date().toISOString(),
      count: fingerprints.length,
      fingerprints,
    };
    await fs.writeFile(path.join(dir, BASELINE_FILE), JSON.stringify(data, null, 2));
  }
}
