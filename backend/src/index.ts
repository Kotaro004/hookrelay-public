import 'dotenv/config';
import { buildApp } from './app.js';
import { assertSecretsKey } from './lib/secrets.js';
import { startWorker } from './lib/deliveryWorker.js';
import { startReconciler } from './lib/reconciler.js';

assertSecretsKey();
const app = await buildApp();
const port = Number(process.env.PORT) || 3001;
await app.listen({ port, host: '0.0.0.0' });

// Render has no free background workers, so the worker runs inside the API
// process by default. Set RUN_WORKER=false when running worker.ts separately.
if (process.env.RUN_WORKER !== 'false') {
  startWorker();
  startReconciler();
  app.log.info('delivery worker started in the API process');
}
