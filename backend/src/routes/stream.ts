import { FastifyPluginAsync } from 'fastify';
import { registerClient } from '../lib/sse.js';
import { randomUUID } from 'node:crypto';

export const streamRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/stream', async (req, reply) => {
    const tenantId = req.tenantId;
    const id = randomUUID();
    const write = (chunk: string) => {
      const writable = reply.raw.write(chunk);
      if (!writable) reply.raw.destroy();
      return writable;
    };
    const cleanup = registerClient({ id, tenantId, write });
    if (!cleanup) {
      return reply.status(429).send({ error: { code: 'STREAM_LIMIT', message: 'Too many active streams for this tenant' } });
    }

    reply.hijack();
    let heartbeat: NodeJS.Timeout | undefined;
    const close = () => { if (heartbeat) clearInterval(heartbeat); cleanup(); };
    heartbeat = setInterval(() => write(': ping\n\n'), 25_000);
    reply.raw.on('close', close);
    reply.raw.on('error', close);
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Content-Type-Options': 'nosniff',
      'X-Accel-Buffering': 'no',
    });
    write(`event: connected\ndata: ${JSON.stringify({ id })}\n\n`);
  });
};
