import { db } from '../db/client.js';
import { deliveries } from '../db/schema.js';
import { eq, and, gte, sql } from 'drizzle-orm';

export async function getEndpointHealth(endpointId: string) {
const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
const rows = await db.select({
total: sql<number>`count(*)::int`,
success: sql<number>`count(*) filter (where ${deliveries.status} = 'success')::int`,
}).from(deliveries)
.where(and(eq(deliveries.endpointId, endpointId), gte(deliveries.createdAt, since)));
const { total, success } = rows[0] ?? { total: 0, success: 0 };
if (total === 0) return { score: 100, total, success };
return { score: Math.round((success / total) * 100), total, success };
}
