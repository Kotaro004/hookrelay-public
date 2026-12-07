import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';
import { db, pool } from '../db/client.js';
import { tenants, endpoints } from '../db/schema.js';
import { encryptSecret } from '../lib/secrets.js';

async function seed() {
  const apiKey = `hrk_${randomBytes(32).toString('hex')}`;
  const [tenant] = await db.insert(tenants).values({
    name: 'Demo Tenant',
    apiKeyHash: createHash('sha256').update(apiKey).digest('hex'),
  }).returning({ id: tenants.id });

  const [endpoint] = await db.insert(endpoints).values({
    tenantId: tenant.id,
    url: 'https://httpbin.org/post',
    description: 'Demo endpoint — replace with your own receiver',
    secret: encryptSecret(`whsec_${randomBytes(24).toString('hex')}`),
    subscribedEvents: ['*'],
  }).returning({ id: endpoints.id });

  console.log('Demo tenant created:', tenant.id);
  console.log('Demo endpoint created:', endpoint.id);
  console.log('\nAPI key (shown once; store it securely):');
  console.log(apiKey);
  console.log('\nSet this value as HOOKRELAY_API_KEY in web/.env.local.');
  await pool.end();
}

seed().catch(async (error) => {
  console.error('Seed failed:', error);
  await pool.end();
  process.exitCode = 1;
});
