import { promises as fs } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { formatABReport } from './report.js';
import type { ABResults } from './schema.js';

/**
 * `npm run eval:ab [results.json]` — render the live A/B metrics table from
 * recorded runs. With no argument, shows the illustrative template so the table
 * format is visible. Record real runs per docs/ab-eval.md.
 */
const arg = process.argv[2];
const file = arg ?? fileURLToPath(new URL('./sample-results.template.json', import.meta.url));
const results = JSON.parse(await fs.readFile(file, 'utf8')) as ABResults;

if (!arg) {
  process.stderr.write(
    'No results file given — showing the ILLUSTRATIVE TEMPLATE (not measured results).\n' +
      'Record real runs per docs/ab-eval.md, then: npm run eval:ab <results.json>\n\n',
  );
}
process.stdout.write('\n' + formatABReport(results) + '\n');
