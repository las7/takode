import { promises as fs } from 'node:fs';
import path from 'node:path';

interface AblationReport {
  repo: string;
  items: number;
  configs: Record<string, { editR5: number; mrr: number }>;
}

const dir = process.argv[2] ?? '/tmp/takode-ablate';
const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.json'));
const reports: AblationReport[] = [];
for (const f of files) {
  try {
    reports.push(JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')) as AblationReport);
  } catch {
    /* skip */
  }
}

const totalItems = reports.reduce((s, r) => s + r.items, 0) || 1;
const names = new Set<string>();
for (const r of reports) for (const n of Object.keys(r.configs)) names.add(n);

// item-weighted (micro) average across repos
const micro = (name: string, metric: 'editR5' | 'mrr'): number => {
  let s = 0;
  for (const r of reports) {
    const cfg = r.configs[name];
    if (cfg) s += cfg[metric] * r.items;
  }
  return s / totalItems;
};

const fullEdit = micro('full', 'editR5');
const fullMrr = micro('full', 'mrr');
const pct = (x: number): string => `${Math.round(x * 100)}%`;

// contribution of each lever = full − (full with that lever removed)
const levers = [...names].filter((n) => n.startsWith('-'));
const rows = levers
  .map((n) => {
    const without = micro(n, 'editR5');
    return { lever: n.slice(1), without, delta: fullEdit - without };
  })
  .sort((a, b) => b.delta - a.delta);

const out: string[] = [];
out.push('takode prepare_task — ablation (each lever removed; Δ = its contribution)\n');
out.push(`repos: ${reports.length} · items: ${totalItems}`);
out.push(`full: edit-recall@5 ${pct(fullEdit)}, MRR ${fullMrr.toFixed(2)}`);
out.push(`lexical-only (grep-like): edit-recall@5 ${pct(micro('lexical-only', 'editR5'))}  →  all structure adds +${pct(fullEdit - micro('lexical-only', 'editR5'))}\n`);
out.push('  lever            edit-recall@5 w/o   Δ (contribution)');
for (const r of rows) {
  const flag = r.delta <= 0.005 ? '   ← dead/harmful (cut?)' : '';
  out.push(`  ${r.lever.padEnd(16)} ${pct(r.without).padStart(6)}            ${(r.delta >= 0 ? '+' : '') + pct(r.delta).padStart(4)}${flag}`);
}
process.stdout.write(out.join('\n') + '\n');
