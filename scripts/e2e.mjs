// End to end through the dashboard: password, CSRF, proxy, delivery and live updates.
// Needs the API (ALLOW_PRIVATE_URLS=true) and the built web app running.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

const WEB = 'http://localhost:3000';
const auth = { Authorization: `Basic ${Buffer.from(`demo:${process.env.DASHBOARD_PASSWORD}`).toString('base64')}` };
const call = (path, { method = 'GET', body, headers = {} } = {}) => fetch(WEB + path, {
  method,
  headers: { ...auth, Origin: WEB, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
  body: body && JSON.stringify(body),
  signal: AbortSignal.timeout(15_000),
});
const step = (name) => console.log(`ok - ${name}`);

for (const path of ['/', '/api/endpoints']) {
  assert.equal((await fetch(WEB + path)).status, 401, path);
}
step('password required');

for (const path of ['/', '/deliveries', '/endpoints', '/logs', '/playground', '/api/stats/overview', '/api/deliveries?status=dlq']) {
  assert.equal((await call(path)).status, 200, path);
}
step('pages and proxy respond');

const foreign = await call('/api/endpoints', { method: 'POST', body: {}, headers: { Origin: 'https://evil.example' } });
assert.equal(foreign.status, 403);
step('cross-origin write refused');

let hits = 0;
const receiver = createServer((req, res) => { hits++; req.resume(); res.end('ok'); });
await new Promise((r) => receiver.listen(4000, '127.0.0.1', r));

const abort = new AbortController();
const stream = await fetch(`${WEB}/api/stream`, { headers: auth, signal: abort.signal });
assert.equal(stream.status, 200);
const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader();
let seen = '';
async function waitFor(text) {
  const timer = setTimeout(() => abort.abort(), 15_000);
  while (!seen.includes(text)) {
    const { value, done } = await reader.read();
    assert.equal(done, false, `stream closed while waiting for ${text}`);
    seen += value;
  }
  clearTimeout(timer);
}
await waitFor('event: connected');

const created = await call('/api/endpoints', { method: 'POST', body: { url: 'http://127.0.0.1:4000/hook' } });
assert.equal(created.status, 200);
const { id } = (await created.json()).data;
assert.equal((await call('/api/events', { method: 'POST', body: { type: 'e2e.test', payload: {} } })).status, 202);
await waitFor('event: delivery.updated');
await waitFor(`"endpointId":"${id}"`);
assert.ok(hits >= 1);
step('webhook delivered and live update received');

// These send no body: they used to fail with 400.
assert.equal((await call(`/api/endpoints/${id}/test`, { method: 'POST' })).status, 200);
assert.equal((await call(`/api/endpoints/${id}/rotate-secret`, { method: 'POST' })).status, 200);
assert.equal((await call(`/api/endpoints/${id}`, { method: 'DELETE' })).status, 200);
step('actions without a body work');

abort.abort();
receiver.close();
