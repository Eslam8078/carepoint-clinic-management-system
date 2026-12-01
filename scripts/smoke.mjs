// Quick smoke check of a running CarePoint deployment. No dependencies, Node 18+.
// Usage: node scripts/smoke.mjs https://carepoint-clinic-system.vercel.app
const site = (process.argv[2] || 'http://localhost:5173').replace(/\/$/, '');
const api = `${site}/api/v1`;
const checks = [];

async function check(name, run) {
  try { await run(); checks.push([name, true]); }
  catch (error) { checks.push([name, false, error.message]); }
}
const expect = (condition, message) => { if (!condition) throw new Error(message); };

await check('web page loads', async () => {
  const res = await fetch(site);
  expect(res.ok, `status ${res.status}`);
  expect((await res.text()).includes('<div id="root">'), 'no React root element');
});
await check('API health is ok', async () => {
  const res = await fetch(`${api}/health`);
  expect(res.ok, `status ${res.status}`);
});
await check('protected route rejects anonymous users (401)', async () => {
  const res = await fetch(`${api}/auth/me`);
  expect(res.status === 401, `status ${res.status}`);
});
await check('wrong password is rejected (401)', async () => {
  const res = await fetch(`${api}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'carepoint' },
    body: JSON.stringify({ email: 'nobody@example.com', password: 'not-a-real-password' }),
  });
  expect(res.status === 401, `status ${res.status}`);
});

for (const [name, ok, detail] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`);
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
