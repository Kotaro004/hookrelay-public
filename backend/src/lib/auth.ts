import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { tenants } from '../db/schema.js';
import { rateLimitInvalidCredential } from './rateLimit.js';

declare module 'fastify' {
  interface FastifyRequest { tenantId: string }
}

export const generateApiKey = () => `hrk_${randomBytes(32).toString('hex')}`;
export const hashApiKey = (key: string) => createHash('sha256').update(key).digest('hex');

export async function authenticate(req: FastifyRequest, reply: FastifyReply) {
  if (req.routeOptions.url === '/healthz') return;
  const match = /^Bearer (hrk_[a-f0-9]{64})$/.exec(req.headers.authorization ?? '');
  let tenant: { id: string } | undefined;
  if (match) {
    const [found] = await db.select({ id: tenants.id }).from(tenants)
      .where(eq(tenants.apiKeyHash, hashApiKey(match[1])));
    tenant = found;
  }
  if (!tenant) {
    if (await rateLimitInvalidCredential(req, reply)) return;
    return reply.status(401).header('WWW-Authenticate', 'Bearer')
      .send({ error: { code: 'UNAUTHORIZED', message: 'Missing or invalid API key' } });
  }
  req.tenantId = tenant.id;
}
