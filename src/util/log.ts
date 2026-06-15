/**
 * stderr-only logger.
 *
 * CRITICAL: when takode runs over stdio, stdout IS the MCP JSON-RPC channel.
 * Anything written to stdout corrupts the protocol and breaks every agent.
 * All takode logging therefore goes to stderr. `console.log` is banned in `src/`
 * by ESLint; this module is the single sanctioned place that touches the console.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

function parseLevel(raw: string | undefined): LogLevel {
  switch ((raw ?? '').toLowerCase()) {
    case 'debug':
      return 'debug';
    case 'warn':
      return 'warn';
    case 'error':
      return 'error';
    case 'info':
      return 'info';
    default:
      return 'info';
  }
}

let threshold: LogLevel = parseLevel(process.env.TAKODE_LOG_LEVEL);

export function setLogLevel(level: LogLevel): void {
  threshold = level;
}

function emit(level: LogLevel, args: unknown[]): void {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[threshold]) return;
  // Always stderr — never stdout.
  console.error(`[takode] ${level}:`, ...args);
}

export const log = {
  debug: (...args: unknown[]): void => emit('debug', args),
  info: (...args: unknown[]): void => emit('info', args),
  warn: (...args: unknown[]): void => emit('warn', args),
  error: (...args: unknown[]): void => emit('error', args),
};
