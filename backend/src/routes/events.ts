import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { ingestEvent } from '../lib/fanout.js';
import { db } from '../db/client.js';
import { events } from '../db/schema.js';
import { eq, desc, and } from 'drizzle-orm';
import { broadcast } from '../lib/sse.js';
import { idParams } from '../lib/validate.js';
import { randomUUID } from 'node:crypto';
const eventSchema = z.object({
  type: z.string().min(1).max(100), payload: z.record(z.unknown()),
  idempotency_key: z.string().min(1).max(200).optional(),
}).strict();
export const eventsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post('/api/events', async (req, reply) => {
    const body = eventSchema.parse(req.body);
    const result = await ingestEvent(req.tenantId, body.type, body.payload, body.idempotency_key ?? randomUUID());
    if (result.idempotencyConflict) return reply.status(409).send({ error: { code: 'IDEMPOTENCY_CONFLICT', message: 'This idempotency key was already used with a different event payload' } });
    if (result.duplicate) return reply.status(200).send({ event: result.event, duplicate: true });
    broadcast(req.tenantId, 'event.created', { event: result.event, deliveries_created: result.deliveriesCreated });
    return reply.status(202).send({ event_id: result.event?.id, deliveries_created: result.deliveriesCreated });
  });
  fastify.get('/api/events', async (req) => {
    const { type } = req.query as { type?: string };
    const where = type ? and(eq(events.tenantId, req.tenantId), eq(events.type, type)) : eq(events.tenantId, req.tenantId);
    return { data: await db.select().from(events).where(where).orderBy(desc(events.createdAt)).limit(100) };
  });
  fastify.get('/api/events/:id', async (req, reply) => {
    const { id } = idParams.parse(req.params);
    const row = await db.query.events.findFirst({ where: and(eq(events.id, id), eq(events.tenantId, req.tenantId)) });
    if (!row) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Event not found' } });
    return { data: row };
  });
};
