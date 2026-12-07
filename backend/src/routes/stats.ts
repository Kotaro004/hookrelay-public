import { FastifyPluginAsync } from 'fastify';
import { getOverviewStats } from '../lib/stats.js';
export const statsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/stats/overview', async (req) => getOverviewStats(req.tenantId));
};
