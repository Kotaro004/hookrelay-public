import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decryptSecret, encryptSecret } from '../src/lib/secrets.ts';

process.env.SECRETS_KEY ??= 'test-only-secrets-key-0123456789abcdef';

test('secrets are encrypted and can be read back', () => {
  const stored = encryptSecret('whsec_abc');
  assert.ok(!stored.includes('whsec_abc'));
  assert.notEqual(stored, encryptSecret('whsec_abc'));
  assert.equal(decryptSecret(stored), 'whsec_abc');
  assert.equal(decryptSecret('whsec_legacy'), 'whsec_legacy');
});

test('a tampered secret is rejected', () => {
  const parts = encryptSecret('whsec_abc').split(':');
  parts[4] = Buffer.from('something else').toString('base64url');
  assert.throws(() => decryptSecret(parts.join(':')));
});
