// Integration tests: need a migrated Postgres and a Redis (see CI).
import assert from 'node:assert/strict';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { buildApp } from '../src/app.ts';
import { db, pool } from '../src/db/client.ts';
import { deliveries, deliveryAttempts, endpoints, events, tenants } from '../src/db/schema.ts';
import { generateApiKey, hashApiKey } from '../src/lib/auth.ts';
import { startWorker } from '../src/lib/deliveryWorker.ts';
import { verifySignature } from '../src/lib/hmac.ts';
import { connection, deliveryQueue } from '../src/lib/queue.ts';
import { reconcileDeliveries } from '../src/lib/reconciler.ts';

let app: Awaited<ReturnType<typeof buildApp>>;
const ids: string[] = [];

async function createTenant(name: string) {
  const key = generateApiKey();
  const [tenant] = await db.insert(tenants).values({ name, apiKeyHash: hashApiKey(key) }).returning();
  ids.push(tenant.id);
  return { authorization: `Bearer ${key}` };
}

before(async () => { app = await buildApp({ logger: false }); });
after(async () => {
  for (const id of ids) await db.delete(tenants).where(eq(tenants.id, id));
  await app.close();
  await deliveryQueue.close();
  connection.disconnect();
  await pool.end();
});

test('requests without a valid API key are refused', async () => {
  for (const headers of [{}, { 'x-tenant-id': '00000000-0000-0000-0000-000000000000' }, { authorization: 'Bearer nope' }]) {
    for (const url of ['/api/events', '/api/deliveries', '/api/endpoints', '/api/stats/overview', '/api/stream']) {
      assert.equal((await app.inject({ url, headers })).statusCode, 401, url);
    }
  }
  assert.equal((await app.inject({ url: '/healthz' })).statusCode, 200);
});

test('private endpoint URLs are refused', async () => {
  const headers = await createTenant('ssrf');
  const res = await app.inject({ method: 'POST', url: '/api/endpoints', headers, payload: { url: 'https://169.254.169.254/' } });
  assert.equal(res.statusCode, 400);
});

test('an event is delivered signed, and other tenants cannot see it', async () => {
  process.env.ALLOW_PRIVATE_URLS = 'true';
  let received: { headers: IncomingHttpHeaders; body: string } | undefined;
  const receiver = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => { received = { headers: req.headers, body }; res.end('ok'); });
  });
  await new Promise<void>((r) => receiver.listen(0, '127.0.0.1', r));
  await deliveryQueue.obliterate({ force: true });
  const worker = startWorker();

  try {
    const owner = await createTenant('owner');
    const other = await createTenant('other');
    const url = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}/hook`;
    const endpoint = (await app.inject({ method: 'POST', url: '/api/endpoints', headers: owner, payload: { url } })).json().data;
    const event = (await app.inject({
      method: 'POST', url: '/api/events', headers: owner, payload: { type: 'invoice.paid', payload: { amount: 1 } },
    })).json();

    let delivery;
    for (let i = 0; i < 100; i++) {
      [delivery] = await db.select().from(deliveries).where(eq(deliveries.eventId, event.event_id));
      if (delivery?.status === 'success') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(delivery?.status, 'success');

    const [, t, v1] = /^t=(\d+),v1=([0-9a-f]+)$/.exec(String(received!.headers['x-hookrelay-signature']))!;
    assert.equal(verifySignature(endpoint.secret, received!.body, v1, Number(t)), true);

    for (const path of [`/api/events/${event.event_id}`, `/api/deliveries/${delivery!.id}`]) {
      assert.equal((await app.inject({ url: path, headers: owner })).statusCode, 200, path);
      assert.equal((await app.inject({ url: path, headers: other })).statusCode, 404, path);
      if (path.includes('/api/deliveries/')) {
        const replaySuccess = await app.inject({ method: 'POST', url: `${path}/replay`, headers: owner });
        assert.equal(replaySuccess.statusCode, 409);
      }
    }
    const replay = await app.inject({ method: 'POST', url: `/api/deliveries/${delivery!.id}/replay`, headers: other });
    assert.equal(replay.statusCode, 404);
    assert.deepEqual((await app.inject({ url: '/api/deliveries', headers: other })).json().data, []);
  } finally {
    await worker.close();
    receiver.close();
    delete process.env.ALLOW_PRIVATE_URLS;
  }
});

// Waits until the delivery reaches a terminal state.
async function settled(id: string) {
  for (let i = 0; i < 100; i++) {
    const [row] = await db.select().from(deliveries).where(eq(deliveries.id, id));
    if (row.status !== 'pending' && row.status !== 'in_progress') return row;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('delivery still pending');
}

test('secrets are stored encrypted and the old one keeps signing after a rotation', async () => {
  const headers = await createTenant('rotation');
  process.env.ALLOW_PRIVATE_URLS = 'true';
  let received: { headers: IncomingHttpHeaders; body: string } | undefined;
  const receiver = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => { received = { headers: req.headers, body }; res.end('ok'); });
  });
  await new Promise<void>((r) => receiver.listen(0, '127.0.0.1', r));

  try {
    const url = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}/hook`;
    const created = (await app.inject({ method: 'POST', url: '/api/endpoints', headers, payload: { url } })).json().data;
    const [row] = await db.select().from(endpoints).where(eq(endpoints.id, created.id));
    assert.match(row.secret, /^enc:v1:/);

    const rotated = (await app.inject({ method: 'POST', url: `/api/endpoints/${created.id}/rotate-secret`, headers })).json().data;
    await app.inject({ method: 'POST', url: `/api/endpoints/${created.id}/test`, headers });

    const header = String(received!.headers['x-hookrelay-signature']);
    const t = Number(/t=(\d+)/.exec(header)![1]);
    const signatures = [...header.matchAll(/v1=([0-9a-f]+)/g)].map((m) => m[1]);
    assert.equal(signatures.length, 2);
    assert.equal(verifySignature(rotated.secret, received!.body, signatures[0], t), true);
    assert.equal(verifySignature(created.secret, received!.body, signatures[1], t), true);

    const listed = (await app.inject({ url: '/api/endpoints', headers })).json().data[0];
    assert.equal(listed.secret, undefined);
    assert.equal(listed.previousSecret, undefined);
  } finally {
    receiver.close();
    delete process.env.ALLOW_PRIVATE_URLS;
  }
});

test('a delivery that never reached the queue is recovered, and a disabled endpoint fails it', async () => {
  const headers = await createTenant('stuck');
  const [tenantId] = ids.slice(-1);
  const [endpoint] = await db.insert(endpoints)
    .values({ tenantId, url: 'https://example.com/hook', secret: 'whsec_x', active: false }).returning();
  const [event] = await db.insert(events)
    .values({ tenantId, type: 'a.b', payload: {}, idempotencyKey: 'stuck-1' }).returning();
  const [delivery] = await db.insert(deliveries).values({
    tenantId, eventId: event.id, endpointId: endpoint.id, updatedAt: new Date(Date.now() - 120_000),
  }).returning();

  await deliveryQueue.obliterate({ force: true });
  const reconciled = await reconcileDeliveries();
  assert.ok(reconciled.enqueued + reconciled.recovered >= 1);
  await reconcileDeliveries();
  const jobs = await deliveryQueue.getJobs(['waiting', 'prioritized']);
  assert.equal(jobs.filter((j) => j.id === delivery.id).length, 1);

  const worker = startWorker();
  try {
    const done = await settled(delivery.id);
    assert.equal(done.status, 'failed');
    assert.equal(done.lastError, 'Endpoint is disabled');
    assert.equal((await app.inject({ url: `/api/deliveries/${delivery.id}`, headers })).statusCode, 200);
  } finally {
    await worker.close();
  }
});

test('idempotency keys reject reuse with a different event payload', async () => {
  const headers = await createTenant('idempotency');
  const payload = { type: 'invoice.paid', payload: { amount: 10 }, idempotency_key: 'invoice-42' };
  const first = await app.inject({ method: 'POST', url: '/api/events', headers, payload });
  assert.equal(first.statusCode, 202);
  const duplicate = await app.inject({ method: 'POST', url: '/api/events', headers, payload });
  assert.equal(duplicate.statusCode, 200);
  assert.equal(duplicate.json().duplicate, true);
  const conflict = await app.inject({
    method: 'POST', url: '/api/events', headers,
    payload: { ...payload, payload: { amount: 99 } },
  });
  assert.equal(conflict.statusCode, 409);
  assert.equal(conflict.json().error.code, 'IDEMPOTENCY_CONFLICT');
});

test('each tenant has its own rate limit', async () => {
  const limited = await buildApp({ logger: false, rateLimitPerMinute: 2 });
  try {
    const noisy = await createTenant('noisy');
    const quiet = await createTenant('quiet');
    for (let i = 0; i < 2; i++) {
      assert.equal((await limited.inject({ url: '/api/events', headers: noisy })).statusCode, 200);
    }
    const blocked = await limited.inject({ url: '/api/events', headers: noisy });
    assert.equal(blocked.statusCode, 429);
    assert.ok(Number(blocked.headers['retry-after']) > 0);
    assert.equal((await limited.inject({ url: '/api/events', headers: quiet })).statusCode, 200);
    assert.equal((await limited.inject({ url: '/healthz' })).statusCode, 200);
  } finally {
    await limited.close();
  }
});

test('latency percentiles come from the recorded attempts of the tenant', async () => {
  const headers = await createTenant('latency');
  const [tenantId] = ids.slice(-1);
  const overview = async () => (await app.inject({ url: '/api/stats/overview', headers })).json();
  assert.equal((await overview()).p95_ms, null);

  const [endpoint] = await db.insert(endpoints)
    .values({ tenantId, url: 'https://example.com/hook', secret: 'whsec_x' }).returning();
  const [event] = await db.insert(events)
    .values({ tenantId, type: 'a.b', payload: {}, idempotencyKey: 'latency-1' }).returning();
  const [delivery] = await db.insert(deliveries)
    .values({ tenantId, eventId: event.id, endpointId: endpoint.id, status: 'success' }).returning();
  await db.insert(deliveryAttempts).values(
    [100, 200, 300].map((durationMs, i) => ({ deliveryId: delivery.id, attemptNumber: i + 1, durationMs })),
  );

  const stats = await overview();
  assert.equal(stats.p50_ms, 200);
  assert.equal(stats.p95_ms, 290);
});
