import { and, asc, eq, isNull, lt, or } from 'drizzle-orm';
import { db } from '../db/client.js';
import { deliveries } from '../db/schema.js';
import { enqueueDelivery } from './queue.js';

// Postgres is authoritative. Recover abandoned in-progress leases after a worker crash,
// then re-enqueue pending rows whose scheduled retry time has arrived.
export async function reconcileDeliveries({ graceMs = 120_000, limit = 100 } = {}) {
  const cutoff = new Date(Date.now() - graceMs);
  const abandoned = await db.select({ id: deliveries.id }).from(deliveries)
    .where(and(eq(deliveries.status, 'in_progress'), lt(deliveries.updatedAt, cutoff)))
    .orderBy(asc(deliveries.updatedAt)).limit(limit);
  for (const { id } of abandoned) {
    await db.update(deliveries).set({
      status: 'pending', nextRetryAt: null, lastError: 'Worker lease expired; delivery recovered',
      updatedAt: new Date(),
    }).where(and(eq(deliveries.id, id), eq(deliveries.status, 'in_progress')));
  }

  const now = new Date();
  const due = await db.select({ id: deliveries.id }).from(deliveries)
    .where(and(eq(deliveries.status, 'pending'), or(isNull(deliveries.nextRetryAt), lt(deliveries.nextRetryAt, now))))
    .orderBy(asc(deliveries.updatedAt)).limit(limit);
  for (const { id } of due) await enqueueDelivery(id);
  return { recovered: abandoned.length, enqueued: due.length };
}

export function startReconciler(intervalMs = Number(process.env.RECONCILE_INTERVAL_MS) || 60_000) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try { await reconcileDeliveries(); }
    catch (error) { console.error('[reconciler]', error); }
    finally { running = false; }
  };
  void run();
  return setInterval(run, intervalMs);
}
