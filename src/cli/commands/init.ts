import { promises as fs } from 'node:fs';
import path from 'node:path';
import { buildContext, resolveRoot } from '../../context/RuntimeContext.js';
import { writeScaffoldConfig } from '../../config/load.js';
import { log } from '../../util/log.js';

/** `takode init` — index the repo, capture a diagnostics baseline, scaffold config. */
export async function runInit(rootArg?: string): Promise<void> {
  const root = resolveRoot(rootArg);
  log.info(`initializing takode in ${root}`);

  const ctx = await buildContext(root);

  const diags = ctx.ts.available
    ? ctx.ts.getAllDiagnostics().filter((d) => d.severity === 'error')
    : [];
  await ctx.baseline.save(diags);
  log.info(`captured baseline: ${diags.length} pre-existing TypeScript error(s) → .takode/baseline.json`);

  const configPath = await writeScaffoldConfig(root, ctx.index);
  log.info(
    configPath
      ? `wrote ${path.relative(root, configPath)} (edit to pin team-authoritative commands)`
      : 'takode.config.json already exists — left as-is',
  );

  await ensureGitignore(root);

  const scripts = ctx.index.scripts.map((s) => s.name).join(', ') || 'none';
  log.info(
    `indexed ${ctx.index.allFiles().length} files (${ctx.index.testFiles().length} tests); scripts: ${scripts}`,
  );
  log.info('done. Next: run `takode install claude`, then open your agent.');
}

async function ensureGitignore(root: string): Promise<void> {
  const file = path.join(root, '.gitignore');
  try {
    const current = await fs.readFile(file, 'utf8');
    if (!/(^|\n)\.takode\/?\s*(\n|$)/.test(current)) {
      await fs.writeFile(file, current.replace(/\n?$/, '\n') + '.takode/\n');
      log.info('added .takode/ to .gitignore');
    }
  } catch {
    await fs.writeFile(file, '.takode/\n');
    log.info('created .gitignore with .takode/');
  }
}
