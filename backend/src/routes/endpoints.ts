import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { db } from '../db/client.js';
import { endpoints } from '../db/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import { getEndpointHealth } from '../lib/health.js';
import { signatureHeader } from '../lib/hmac.js';
import { activeSecrets, encryptSecret } from '../lib/secrets.js';
import { assertSafeUrl, safePost } from '../lib/ssrf.js';
import { idParams } from '../lib/validate.js';

const createSchema = z.object({
url: z.string().url().max(2048),
description: z.string().max(500).optional(),
subscribed_events: z.array(z.string().min(1).max(100)).max(50).default(['*']),
});
const patchSchema = z.object({
url: z.string().url().max(2048).optional(),
description: z.string().max(500).optional(),
subscribed_events: z.array(z.string().min(1).max(100)).max(50).optional(),
active: z.boolean().optional(),
});
const generateSecret = () => `whsec_${randomBytes(24).toString('hex')}`;

// Stored secrets, encrypted or not, never leave the API.
const toPublic = ({ secret, previousSecret, previousSecretExpiresAt, ...row }: typeof endpoints.$inferSelect) => row;

export const endpointsRoutes: FastifyPluginAsync = async (fastify) => {
fastify.get('/api/endpoints', async (req) => {
const tenantId = req.tenantId;
const rows = await db.select().from(endpoints).where(eq(endpoints.tenantId, tenantId));
const data = await Promise.all(rows.map(async (e) => ({
...toPublic(e), health: await getEndpointHealth(e.id),
})));
return { data };
});

fastify.post('/api/endpoints', async (req) => {
const tenantId = req.tenantId;
const body = createSchema.parse(req.body);
await assertSafeUrl(body.url);
const secret = generateSecret();
const [row] = await db.insert(endpoints).values({
tenantId, url: body.url, description: body.description,
subscribedEvents: body.subscribed_events, secret: encryptSecret(secret),
}).returning();
return { data: { ...toPublic(row), secret } };
});

fastify.patch('/api/endpoints/:id', async (req, reply) => {
const tenantId = req.tenantId;
const { id } = idParams.parse(req.params);
const body = patchSchema.parse(req.body);
if (body.url) await assertSafeUrl(body.url);
const [row] = await db.update(endpoints)
.set({ ...body, subscribedEvents: body.subscribed_events, updatedAt: new Date() })
.where(and(eq(endpoints.id, id), eq(endpoints.tenantId, tenantId))).returning();
if (!row) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Endpoint not found' } });
return { data: toPublic(row) };
});

fastify.delete('/api/endpoints/:id', async (req) => {
const tenantId = req.tenantId;
const { id } = idParams.parse(req.params);
await db.delete(endpoints).where(and(eq(endpoints.id, id), eq(endpoints.tenantId, tenantId)));
return { ok: true };
});

fastify.post('/api/endpoints/:id/rotate-secret', async (req, reply) => {
const tenantId = req.tenantId;
const { id } = idParams.parse(req.params);
const newSecret = generateSecret();
const expiresAt = new Date(Date.now() + 86_400_000);
// previousSecret takes the old column value in the same statement.
const [row] = await db.update(endpoints).set({
secret: encryptSecret(newSecret), previousSecret: sql`${endpoints.secret}`,
previousSecretExpiresAt: expiresAt, updatedAt: new Date(),
})
.where(and(eq(endpoints.id, id), eq(endpoints.tenantId, tenantId))).returning();
if (!row) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Endpoint not found' } });
return { data: { secret: newSecret, old_secret_expires_at: expiresAt.toISOString() } };
});

fastify.post('/api/endpoints/:id/test', async (req, reply) => {
const tenantId = req.tenantId;
const { id } = idParams.parse(req.params);
const [ep] = await db.select().from(endpoints).where(and(eq(endpoints.id, id), eq(endpoints.tenantId, tenantId)));
if (!ep) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Endpoint not found' } });
const start = Date.now();
const body = JSON.stringify({ event: 'ping', timestamp: Date.now() });
const timestamp = Math.floor(Date.now() / 1000);
try {
const res = await safePost(ep.url, {
'Content-Type': 'application/json',
'X-Hookrelay-Test': 'ping',
'X-Hookrelay-Signature': signatureHeader(activeSecrets(ep), body, timestamp),
}, body);
return { ok: res.status >= 200 && res.status < 300, status: res.status, duration_ms: Date.now() - start };
} catch (e: any) {
return { ok: false, error: e.message, duration_ms: Date.now() - start };
}
});
};
