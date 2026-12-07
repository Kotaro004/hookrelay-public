import Fastify, { type FastifyError } from 'fastify';
import cors from '@fastify/cors';
import { ZodError } from 'zod';
import { authenticate } from './lib/auth.js';
import { rateLimit } from './lib/rateLimit.js';
import { UnsafeUrlError } from './lib/ssrf.js';
import { eventsRoutes } from './routes/events.js';
import { endpointsRoutes } from './routes/endpoints.js';
import { deliveriesRoutes } from './routes/deliveries.js';
import { statsRoutes } from './routes/stats.js';
import { streamRoutes } from './routes/stream.js';

export async function buildApp({
  logger = true,
  rateLimitPerMinute = Number(process.env.RATE_LIMIT_PER_MINUTE) || 600,
} = {}) {
  const app = Fastify({ logger, bodyLimit: 256 * 1024 });

  // The dashboard talks to the API server-to-server, so no browser origin is
  // allowed unless CORS_ORIGINS lists it.
  const origins = process.env.CORS_ORIGINS?.split(',').map((o) => o.trim()).filter(Boolean);
  await app.register(cors, { origin: origins?.length ? origins : false });

  app.addHook('onRequest', async (_req, reply) => {
    reply.headers({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
      'Cache-Control': 'no-store',
    });
  });
  app.decorateRequest('tenantId', '');
  app.addHook('onRequest', authenticate);
  app.addHook('onRequest', rateLimit(rateLimitPerMinute));

  app.setErrorHandler((error: FastifyError, req, reply) => {
    if (error instanceof ZodError) {
      const message = error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message } });
    }
    if (error instanceof UnsafeUrlError) {
      return reply.status(400).send({ error: { code: 'UNSAFE_URL', message: error.message } });
    }
    if (error.statusCode && error.statusCode < 500) {
      return reply.status(error.statusCode).send({ error: { code: 'BAD_REQUEST', message: error.message } });
    }
    req.log.error(error);
    return reply.status(500).send({ error: { code: 'INTERNAL', message: 'Internal server error' } });
  });

  app.get('/healthz', async () => ({ ok: true }));

  await app.register(eventsRoutes);
  await app.register(endpointsRoutes);
  await app.register(deliveriesRoutes);
  await app.register(statsRoutes);
  await app.register(streamRoutes);
  return app;
}
