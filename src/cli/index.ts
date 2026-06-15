#!/usr/bin/env node
import path from 'node:path';
import { Command } from 'commander';
import { runStdio } from '../server/runStdio.js';
import { SERVER_VERSION } from '../server/createServer.js';
import { log } from '../util/log.js';

const program = new Command();

program
  .name('takode')
  .description('MCP runtime that helps AI coding agents plan and validate multi-file changes')
  .version(SERVER_VERSION);

program
  .command('start')
  .description('Start the takode MCP server over stdio (this is what agents spawn)')
  .action(async () => {
    await runStdio();
  });

program
  .command('init')
  .description('Index the repo, capture a diagnostics baseline, and scaffold takode.config.json')
  .argument('[root]', 'repo root (default: current directory)')
  .action(async (root: string | undefined) => {
    const { runInit } = await import('./commands/init.js');
    await runInit(root);
  });

program
  .command('install')
  .description('Wire takode into an agent (claude) by merging its MCP server config')
  .argument('<agent>', 'agent to configure: claude')
  .option('--scope <scope>', 'project (.mcp.json) or user (~/.claude.json)', 'project')
  .option('--local', 'point the agent at this local build instead of `npx takode`')
  .action(async (agent: string, opts: { scope?: string; local?: boolean }) => {
    const { runInstall } = await import('./commands/install.js');
    await runInstall(agent, opts);
  });

program
  .command('index')
  .description('Build the repo index and print it as JSON (debug)')
  .argument('[root]', 'repo root (default: current directory)')
  .option('--pretty', 'pretty-print the JSON')
  .action(async (root: string | undefined, opts: { pretty?: boolean }) => {
    // Lazy import so `start` never pays to load the indexer/TS compiler.
    const { RepoIndex } = await import('../repo/index.js');
    const resolved = path.resolve(root ?? process.cwd());
    const index = await RepoIndex.build(resolved);
    const json = JSON.stringify(index.toJSON(), null, opts.pretty ? 2 : undefined);
    // CLI debug output → stdout is fine here (this is not the MCP stdio session).
    process.stdout.write(json + '\n');
    log.info(`indexed ${index.allFiles().length} files under ${resolved}`);
  });

program.parseAsync(process.argv).catch((err: unknown) => {
  log.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
  process.exit(1);
});
