import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

// Signing secrets must be readable to sign, so they are encrypted, not hashed.
// AES-256-GCM, stored as enc:v1:<iv>:<tag>:<ciphertext> in base64url.
const PREFIX = 'enc:v1:';

function key() {
  const raw = process.env.SECRETS_KEY;
  if (!raw || raw.length < 32) throw new Error('SECRETS_KEY must be set to at least 32 random characters');
  // SECRETS_KEY is random, not a password: a fast hash only fixes its length.
  return createHash('sha256').update(raw).digest();
}

/** Fail at startup instead of on the first delivery. */
export const assertSecretsKey = () => { key(); };

export const isEncrypted = (value: string) => value.startsWith(PREFIX);

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return PREFIX + [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join(':');
}

export function decryptSecret(stored: string): string {
  // Rows written before encryption existed stay usable until they are migrated.
  if (!isEncrypted(stored)) return stored;
  const [iv, tag, data] = stored.slice(PREFIX.length).split(':').map((p) => Buffer.from(p, 'base64url'));
  const decipher = createDecipheriv('aes-256-gcm', key(), iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/** The current secret, plus the previous one while its grace period lasts. */
export function activeSecrets(endpoint: {
  secret: string; previousSecret: string | null; previousSecretExpiresAt: Date | null;
}): string[] {
  const secrets = [decryptSecret(endpoint.secret)];
  const { previousSecret, previousSecretExpiresAt } = endpoint;
  if (previousSecret && previousSecretExpiresAt && previousSecretExpiresAt > new Date()) {
    secrets.push(decryptSecret(previousSecret));
  }
  return secrets;
}
