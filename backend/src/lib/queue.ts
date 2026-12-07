import { Queue } from 'bullmq';
import IORedis from 'ioredis';

export const connection = new IORedis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });

export const BACKOFF_MS = 1000;

export const deliveryQueue = new Queue('deliveries', {
  connection,
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: 'exponential', delay: BACKOFF_MS },
    // The job id is the delivery id, so finished jobs must be removed:
    // a retained one would make BullMQ ignore a later re-enqueue.
    removeOnComplete: true,
    removeOnFail: true,
  },
});

// Safe to call twice: while a job for this delivery exists, BullMQ ignores the add.
export async function enqueueDelivery(deliveryId: string, timeoutMs = 2000) {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      deliveryQueue.add('deliver', { deliveryId }, { jobId: deliveryId }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Queue timeout')), timeoutMs); }),
    ]);
    return true;
  } catch (e) {
    // The delivery is already saved as pending: the reconciler will pick it up.
    console.error('[queue] could not enqueue delivery', deliveryId, e);
    return false;
  } finally {
    clearTimeout(timer);
  }
}
