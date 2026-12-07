// One-off: encrypts signing secrets stored in plain text. Safe to run again.
import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db, pool } from '../db/client.js';
import { endpoints } from '../db/schema.js';
import { encryptSecret, isEncrypted } from '../lib/secrets.js';

const rows = await db.select({ id: endpoints.id, secret: endpoints.secret }).from(endpoints);
let updated = 0;
for (const row of rows) {
  if (isEncrypted(row.secret)) continue;
  await db.update(endpoints).set({ secret: encryptSecret(row.secret) }).where(eq(endpoints.id, row.id));
  updated++;
}
console.log(`Encrypted ${updated} of ${rows.length} secrets.`);
await pool.end();
