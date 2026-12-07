import { createHash } from 'node:crypto';
import { db } from '../db/client.js';
import { events, endpoints, deliveries } from '../db/schema.js';
import { enqueueDelivery } from './queue.js';
import { eq, and } from 'drizzle-orm';

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
}
export function hashPayload(payload: unknown): string {
  return createHash('sha256').update(canonicalJson(payload)).digest('hex');
}
export async function ingestEvent(tenantId: string, type: string, payload: unknown, idempotencyKey: string) {
  const payloadHash = hashPayload({ type, payload });
  const result = await db.transaction(async (tx) => {
    const [event] = await tx.insert(events).values({ tenantId, type, payload, idempotencyKey, payloadHash }).onConflictDoNothing().returning();
    if (!event) return null;
    const activeEndpoints = await tx.select().from(endpoints).where(and(eq(endpoints.tenantId, tenantId), eq(endpoints.active, true)));
    const matching = activeEndpoints.filter((ep) => ep.subscribedEvents.includes('*') || ep.subscribedEvents.includes(type));
    const created = matching.length ? await tx.insert(deliveries)
      .values(matching.map((ep) => ({ tenantId, eventId: event.id, endpointId: ep.id }))).returning({ id: deliveries.id }) : [];
    return { event, created };
  });
  if (!result) {
    const existing = await db.query.events.findFirst({ where: and(eq(events.tenantId, tenantId), eq(events.idempotencyKey, idempotencyKey)) });
    return { event: existing, deliveriesCreated: 0, duplicate: true, idempotencyConflict: Boolean(existing && hashPayload({ type: existing.type, payload: existing.payload }) !== payloadHash) };
  }
  await Promise.all(result.created.map((d) => enqueueDelivery(d.id)));
  return { event: result.event, deliveriesCreated: result.created.length, duplicate: false, idempotencyConflict: false };
}
