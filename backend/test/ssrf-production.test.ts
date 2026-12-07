import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSafeUrl, UnsafeUrlError } from '../src/lib/ssrf.ts';

test('private URL override is ignored in production', async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousOverride = process.env.ALLOW_PRIVATE_URLS;
  process.env.NODE_ENV = 'production';
  process.env.ALLOW_PRIVATE_URLS = 'true';
  try {
    await assert.rejects(assertSafeUrl('http://127.0.0.1:8080/'), UnsafeUrlError);
    await assert.rejects(assertSafeUrl('https://127.0.0.1/'), UnsafeUrlError);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousOverride === undefined) delete process.env.ALLOW_PRIVATE_URLS;
    else process.env.ALLOW_PRIVATE_URLS = previousOverride;
  }
});
