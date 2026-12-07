import { Worker } from 'bullmq';
import { and, eq } from 'drizzle-orm';
import { BACKOFF_MS, connection } from './queue.js';
import { signatureHeader } from './hmac.js';
import { activeSecrets } from './secrets.js';
import { db } from '../db/client.js';
import { deliveries, deliveryAttempts, endpoints, events } from '../db/schema.js';
import { broadcast } from './sse.js';
import { safePost } from './ssrf.js';

export function startWorker() {
  return new Worker('deliveries', async (job) => {
    const { deliveryId } = job.data as { deliveryId: string };
    // A single atomic state transition prevents two workers delivering the same row concurrently.
    const [delivery] = await db.update(deliveries)
      .set({ status: 'in_progress', updatedAt: new Date() })
      .where(and(eq(deliveries.id, deliveryId), eq(deliveries.status, 'pending')))
      .returning();
    if (!delivery) return;

    const [endpoint] = await db.select().from(endpoints).where(eq(endpoints.id, delivery.endpointId));
    const [event] = await db.select().from(events).where(eq(events.id, delivery.eventId));
    if (!endpoint || !event) {
      const [failed] = await db.update(deliveries).set({
        status: 'failed', lastError: 'Delivery endpoint or event no longer exists',
        nextRetryAt: null, updatedAt: new Date(),
      }).where(eq(deliveries.id, delivery.id)).returning();
      broadcast(delivery.tenantId, 'delivery.updated', { delivery: failed });
      return;
    }
    if (!endpoint.active) {
      const [failed] = await db.update(deliveries).set({
        status: 'failed', lastError: 'Endpoint is disabled', nextRetryAt: null, updatedAt: new Date(),
      }).where(eq(deliveries.id, delivery.id)).returning();
      broadcast(delivery.tenantId, 'delivery.updated', { delivery: failed });
      return;
    }

    const rawBody = JSON.stringify({
      id: event.id, type: event.type, data: event.payload, created_at: event.createdAt.toISOString(),
    });
    const timestamp = Math.floor(Date.now() / 1000);
    const startedAt = Date.now();
    let statusCode: number | undefined;
    let responseBody = '';
    let error: string | undefined;
    try {
      const response = await safePost(endpoint.url, {
        'Content-Type': 'application/json',
        'X-Hookrelay-Signature': signatureHeader(activeSecrets(endpoint), rawBody, timestamp),
      }, rawBody);
      statusCode = response.status;
      responseBody = response.body;
      if (statusCode < 200 || statusCode >= 300) throw new Error(`HTTP ${statusCode}`);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'Unknown delivery error';
    }

    const duration = Date.now() - startedAt;
    const attemptNumber = delivery.attempts + 1;
    const success = statusCode !== undefined && statusCode >= 200 && statusCode < 300;
    const finalAttempt = !success && attemptNumber >= delivery.maxAttempts;
    const status = success ? 'success' : finalAttempt ? 'dlq' : 'pending';
    const nextRetryAt = status === 'pending'
      ? new Date(Date.now() + BACKOFF_MS * 2 ** job.attemptsMade)
      : null;

    const updated = await db.transaction(async (tx) => {
      await tx.insert(deliveryAttempts).values({
        deliveryId: delivery.id, attemptNumber, statusCode, responseBody, error, durationMs: duration,
      });
      const [row] = await tx.update(deliveries).set({
        nextRetryAt, attempts: attemptNumber, status,
        lastStatusCode: statusCode ?? null, lastError: error ?? null, updatedAt: new Date(),
      }).where(and(eq(deliveries.id, delivery.id), eq(deliveries.status, 'in_progress'))).returning();
      return row;
    });
    if (!updated) return;
    broadcast(delivery.tenantId, 'delivery.updated', {
      delivery: updated, attempt: { attemptNumber, statusCode, error, durationMs: duration },
    });
    if (status === 'dlq') broadcast(delivery.tenantId, 'delivery.dlq', { delivery: updated });
    if (status === 'pending') throw new Error(error ?? 'Delivery failed');
  }, { connection, concurrency: Math.max(1, Math.min(20, Number(process.env.WORKER_CONCURRENCY) || 5)) });
}
