import { FastifyPluginAsync } from 'fastify';
import { db } from '../db/client.js';
import { deliveries, deliveryAttempts, events, endpoints } from '../db/schema.js';
import { eq, and, desc, inArray } from 'drizzle-orm';
import { deliveryQueue, enqueueDelivery } from '../lib/queue.js';
import { broadcast } from '../lib/sse.js';
import { idParams } from '../lib/validate.js';
import { z } from 'zod';

const listQuery = z.object({
status: z.enum(['all', ...deliveries.status.enumValues]).optional(),
limit: z.coerce.number().int().min(1).max(100).default(100),
});
const bulkBody = z.object({ ids: z.array(z.string().uuid()).min(1).max(100) });

// A replay must run now, so drop a job that is waiting for its backoff.
// (A job being processed is locked and stays.)
async function requeue(id: string) {
await deliveryQueue.remove(id);
await enqueueDelivery(id);
}

export const deliveriesRoutes: FastifyPluginAsync = async (fastify) => {
fastify.get('/api/deliveries', async (req) => {
const tenantId = req.tenantId;
const { status, limit } = listQuery.parse(req.query);
const where = status && status !== 'all'
? and(eq(deliveries.tenantId, tenantId), eq(deliveries.status, status))
: eq(deliveries.tenantId, tenantId);

const rows = await db.select({
  id: deliveries.id, eventId: deliveries.eventId, endpointId: deliveries.endpointId,
  endpointUrl: endpoints.url, eventType: events.type,
  status: deliveries.status, attempts: deliveries.attempts,
  maxAttempts: deliveries.maxAttempts, createdAt: deliveries.createdAt,
}).from(deliveries)
  .leftJoin(endpoints, eq(deliveries.endpointId, endpoints.id))
  .leftJoin(events, eq(deliveries.eventId, events.id))
  .where(where).orderBy(desc(deliveries.createdAt)).limit(limit);
return { data: rows };

});

fastify.get('/api/deliveries/:id', async (req, reply) => {
const { id } = idParams.parse(req.params);
const [delivery] = await db.select().from(deliveries)
.where(and(eq(deliveries.id, id), eq(deliveries.tenantId, req.tenantId)));
if (!delivery) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Delivery not found' } });
const [event] = await db.select().from(events).where(eq(events.id, delivery.eventId));
const [endpoint] = await db.select().from(endpoints).where(eq(endpoints.id, delivery.endpointId));
const attempts = await db.select().from(deliveryAttempts)
.where(eq(deliveryAttempts.deliveryId, id)).orderBy(deliveryAttempts.attemptNumber);
return { data: { ...delivery, event, endpoint: { ...endpoint, secret: undefined, previousSecret: undefined, previousSecretExpiresAt: undefined }, attempts } };
});

fastify.post('/api/deliveries/:id/replay', async (req, reply) => {
const tenantId = req.tenantId;
const { id } = idParams.parse(req.params);
const [d] = await db.update(deliveries)
.set({ status: 'pending', attempts: 0, lastError: null, nextRetryAt: null, updatedAt: new Date() })
.where(and(eq(deliveries.id, id), eq(deliveries.tenantId, tenantId), inArray(deliveries.status, ['failed', 'dlq']))).returning();
if (!d) {
  const [existing] = await db.select({ id: deliveries.id, status: deliveries.status }).from(deliveries)
    .where(and(eq(deliveries.id, id), eq(deliveries.tenantId, tenantId)));
  if (!existing) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Delivery not found' } });
  return reply.status(409).send({ error: { code: 'DELIVERY_NOT_REPLAYABLE', message: `Cannot replay a delivery in ${existing.status} state` } });
}
await requeue(d.id);
broadcast(tenantId, 'delivery.updated', { delivery: d });
return { data: d };
});

fastify.post('/api/deliveries/bulk-replay', async (req) => {
const tenantId = req.tenantId;
const { ids } = bulkBody.parse(req.body);
let requeued = 0;
for (const id of ids) {
const [d] = await db.update(deliveries)
.set({ status: 'pending', attempts: 0, lastError: null, nextRetryAt: null, updatedAt: new Date() })
.where(and(eq(deliveries.id, id), eq(deliveries.tenantId, tenantId), inArray(deliveries.status, ['failed', 'dlq']))).returning();
if (d) { await requeue(d.id); requeued++; }
}
return { requeued };
});
};
