// Stdout-discipline + tool smoke test against the BUILT binary, run from a repo root.
// Verifies: (1) stdout carries only valid JSON-RPC frames, (2) logs go to stderr,
// (3) tools/list returns ping + inspect_change, (4) inspect_change returns a result.
import { spawn } from 'node:child_process';

const child = spawn('node', ['dist/index.js', 'start'], { stdio: ['pipe', 'pipe', 'pipe'] });
let out = '';
let err = '';
child.stdout.on('data', (d) => (out += d.toString()));
child.stderr.on('data', (d) => (err += d.toString()));

const send = (o) => child.stdin.write(JSON.stringify(o) + '\n');

send({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'smoke', version: '0.0.0' },
  },
});

setTimeout(() => {
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
}, 600);

setTimeout(() => {
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'inspect_change', arguments: {} } });
}, 1200);

setTimeout(() => {
  child.kill();
  const lines = out.split('\n').filter((l) => l.trim().length);
  let allJson = true;
  for (const l of lines) {
    try {
      JSON.parse(l);
    } catch {
      allJson = false;
      console.log('NON-JSON STDOUT LINE:', JSON.stringify(l));
    }
  }
  const hasTools = out.includes('"ping"') && out.includes('"inspect_change"');
  const inspectReturned = out.includes('"newDiagnosticCount"') || out.includes('"isGitRepo"');
  const logsOnStderr = err.includes('[takode]');
  console.log('stdout frames:', lines.length, '| all valid JSON:', allJson);
  console.log('tools/list has ping + inspect_change:', hasTools);
  console.log('inspect_change returned a structured result:', inspectReturned);
  console.log('logs went to stderr:', logsOnStderr);
  const ok = allJson && hasTools && inspectReturned && logsOnStderr;
  console.log(ok ? 'SMOKE PASS' : 'SMOKE FAIL');
  process.exit(ok ? 0 : 1);
}, 3500);
