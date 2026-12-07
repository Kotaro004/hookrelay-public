import { createHmac, timingSafeEqual } from 'node:crypto';
export function signPayload(secret: string, payload: string, timestamp: number): string {
return createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
}
// One v1 per valid secret: during a rotation receivers can verify with either.
export function signatureHeader(secrets: string[], payload: string, timestamp: number): string {
return [`t=${timestamp}`, ...secrets.map((s) => `v1=${signPayload(s, payload, timestamp)}`)].join(',');
}
export function verifySignature(secret: string, payload: string, signature: string, timestamp: number, toleranceSeconds = 300): boolean {
const now = Math.floor(Date.now() / 1000);
if (Math.abs(now - timestamp) > toleranceSeconds) return false;
const expected = signPayload(secret, payload, timestamp);
const a = Buffer.from(expected, 'hex');
const b = Buffer.from(signature, 'hex');
if (a.length !== b.length) return false;
return timingSafeEqual(a, b);
}
