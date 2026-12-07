import { db } from '../db/client.js';
import { deliveryAttempts, deliveries } from '../db/schema.js';
import { and, eq, gte, sql } from 'drizzle-orm';

export async function getOverviewStats(tenantId: string) {
  const since = new Date(Date.now() - 86_400_000);
  const [totals] = await db.select({
    total: sql<number>`count(*)::int`,
    success: sql<number>`count(*) filter (where ${deliveries.status} = 'success')::int`,
    dlq: sql<number>`count(*) filter (where ${deliveries.status} = 'dlq')::int`,
    failed: sql<number>`count(*) filter (where ${deliveries.status} in ('failed','dlq'))::int`,
  }).from(deliveries).where(and(eq(deliveries.tenantId, tenantId), gte(deliveries.createdAt, since)));
  const series = await db.select({
    hour: sql<string>`date_trunc('hour', ${deliveries.createdAt})::text`,
    success: sql<number>`count(*) filter (where ${deliveries.status} = 'success')::int`,
    failed: sql<number>`count(*) filter (where ${deliveries.status} in ('failed','dlq'))::int`,
  }).from(deliveries)
    .where(and(eq(deliveries.tenantId, tenantId), gte(deliveries.createdAt, since)))
    .groupBy(sql`date_trunc('hour', ${deliveries.createdAt})`)
    .orderBy(sql`date_trunc('hour', ${deliveries.createdAt})`);
  const [latency] = await db.select({
    p50: sql<number | null>`percentile_cont(0.50) within group (order by ${deliveryAttempts.durationMs})`,
    p95: sql<number | null>`percentile_cont(0.95) within group (order by ${deliveryAttempts.durationMs})`,
    samples: sql<number>`count(${deliveryAttempts.id})::int`,
  }).from(deliveryAttempts)
    .innerJoin(deliveries, eq(deliveryAttempts.deliveryId, deliveries.id))
    .where(and(eq(deliveries.tenantId, tenantId), gte(deliveryAttempts.createdAt, since)));
  return {
    success_rate_24h: totals.total > 0 ? Math.round((totals.success / totals.total) * 100) : null,
    deliveries_24h: totals.total, dlq_count: totals.dlq, failed_24h: totals.failed,
    p50_ms: latency.samples ? Math.round(Number(latency.p50)) : null,
    p95_ms: latency.samples ? Math.round(Number(latency.p95)) : null,
    latency_samples_24h: latency.samples, series_24h: series,
  };
}
