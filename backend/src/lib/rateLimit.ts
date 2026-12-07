import type { FastifyReply, FastifyRequest } from 'fastify';
import { connection } from './queue.js';

const SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { count, redis.call('PTTL', KEYS[1]) }
`;
const WINDOW_MS = 60_000;
const REDIS_TIMEOUT_MS = 750;

async function hit(key: string): Promise<[number, number]> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      connection.eval(SCRIPT, 1, `ratelimit:${key}`, WINDOW_MS) as Promise<[number, number]>,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Redis rate-limit timeout')), REDIS_TIMEOUT_MS); }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function applyLimit(req: FastifyRequest, reply: FastifyReply, identity: string, max: number): Promise<boolean> {
  let count: number, ttl: number;
  try {
    [count, ttl] = await hit(identity);
  } catch (error) {
    req.log.error({ err: error }, 'rate limiter unavailable');
    reply.status(503).header('Retry-After', '1').send({
      error: { code: 'RATE_LIMIT_UNAVAILABLE', message: 'Request temporarily unavailable' },
    });
    return true;
  }
  const reset = Math.max(1, Math.ceil(ttl / 1000));
  reply.headers({
    'RateLimit-Limit': max,
    'RateLimit-Remaining': Math.max(0, max - count),
    'RateLimit-Reset': reset,
  });
  if (count > max) {
    reply.header('Retry-After', reset).status(429)
      .send({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } });
    return true;
  }
  return false;
}

// Invalid/missing credentials are IP-limited; valid API traffic is isolated by tenant.
export async function rateLimitInvalidCredential(req: FastifyRequest, reply: FastifyReply): Promise<boolean> {
  return applyLimit(req, reply, `ip:${req.ip}`, Number(process.env.IP_RATE_LIMIT_PER_MINUTE) || 120);
}

export function rateLimit(max: number) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (req.routeOptions.url === '/healthz' || !req.tenantId) return;
    return applyLimit(req, reply, `tenant:${req.tenantId}`, max);
  };
}
