/** Boots the local stack, runs the browser journeys against it, then shuts everything down. */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const procs = [];
const start = (cmd, args, cwd) => {
  const p = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  p.stdout.on('data', (d) => process.env.VERBOSE && process.stdout.write(d));
  p.stderr.on('data', (d) => process.env.VERBOSE && process.stderr.write(d));
  procs.push(p); return p;
};
const stopAll = () => { for (const p of procs) { try { p.kill('SIGKILL'); } catch {} } };
const waitFor = async (url, tries = 90) => { for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.ok) return true; } catch {} await sleep(1000); } return false; };

try {
  start('npx', ['tsx', 'scripts/preview.ts'], '/tmp/cp/server');
  start('npx', ['vite', 'preview', '--port', '5173', '--strictPort'], '/tmp/cp/client');
  if (!(await waitFor('http://localhost:4000/api/v1/health'))) throw new Error('API did not start');
  if (!(await waitFor('http://localhost:5173/'))) throw new Error('client did not start');
  const { runJourneys } = await import('./journeys.mjs');
  const results = await runJourneys();
  const failed = results.filter((r) => !r.ok);
  console.log('\n===== E2E SUMMARY =====');
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.error ? ' :: ' + r.error : ''}`);
  console.log(`${results.length - failed.length}/${results.length} journeys passed`);
  process.exitCode = failed.length ? 1 : 0;
} finally { stopAll(); }
