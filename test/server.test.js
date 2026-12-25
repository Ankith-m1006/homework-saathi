import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const PORT = 5199;
let proc;
before(async () => {
  proc = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(PORT), SARVAM_API_KEY: '' }, stdio: 'pipe' });
  await new Promise((r) => proc.stdout.once('data', r));
});
after(() => proc.kill());
const u = (p) => `http://127.0.0.1:${PORT}${p}`;

test('serves the app and health', async () => {
  assert.equal((await fetch(u('/'))).status, 200);
  assert.equal((await fetch(u('/app.js'))).status, 200);
  const h = await (await fetch(u('/health'))).json();
  assert.equal(h.ok, true);
});
test('rejects non-images and empty photos', async () => {
  assert.equal((await fetch(u('/api/explain'), { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'hi' })).status, 415);
  assert.equal((await fetch(u('/api/explain'), { method: 'POST', headers: { 'content-type': 'image/png' }, body: 'x' })).status, 400);
});
test('no path traversal', async () => {
  assert.equal((await fetch(u('/..%2F..%2Fserver.js'))).status, 404);
});
test('missing key gives a plain error, not a crash', async () => {
  const r = await fetch(u('/api/explain'), { method: 'POST', headers: { 'content-type': 'image/png' }, body: Buffer.alloc(2000, 1) });
  const { id } = await r.json();
  let s;
  for (let i = 0; i < 20; i++) { s = await (await fetch(u('/api/job/' + id))).json(); if (s.stage === 'error') break; await new Promise((ok) => setTimeout(ok, 100)); }
  assert.equal(s.stage, 'error');
  assert.match(s.error, /no Sarvam key/);
});
