// Standalone worker process, for hosts that can run it separately from the API.
// dotenv must stay first: the imports below read process.env when they load.
import 'dotenv/config';
import { startWorker } from './lib/deliveryWorker.js';
import { startReconciler } from './lib/reconciler.js';
import { assertSecretsKey } from './lib/secrets.js';

assertSecretsKey();
startWorker();
startReconciler();
console.log('[worker] listening for jobs');
