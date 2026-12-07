import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { assertSafeUrl, isPublicAddress, safePost, UnsafeUrlError } from '../src/lib/ssrf.ts';

test('private and reserved addresses are rejected', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1',
    '0.0.0.0', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::']) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) assert.equal(isPublicAddress(ip), true, ip);
});

test('unsafe URLs are rejected', async () => {
  delete process.env.ALLOW_PRIVATE_URLS;
  for (const url of ['http://example.com', 'file:///etc/passwd', 'https://127.0.0.1/x', 'https://2130706433/',
    'https://[::1]/', 'https://[::ffff:169.254.169.254]/', 'https://user:pass@8.8.8.8/', 'https://localhost/']) {
    await assert.rejects(assertSafeUrl(url), UnsafeUrlError, url);
  }
});

test('the connection itself refuses hostnames that resolve to private addresses', async () => {
  delete process.env.ALLOW_PRIVATE_URLS;
  await assert.rejects(safePost('https://localhost:1/', {}, '{}'), UnsafeUrlError);
});

test('redirects are not followed and the response is capped', async () => {
  process.env.ALLOW_PRIVATE_URLS = 'true';
  const paths: string[] = [];
  const server = createServer((req, res) => {
    paths.push(req.url!);
    if (req.url === '/redirect') return res.writeHead(302, { Location: '/secret' }).end();
    res.end('x'.repeat(100_000));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://localhost:${(server.address() as AddressInfo).port}`;
  try {
    assert.equal((await safePost(`${base}/redirect`, {}, '{}')).status, 302);
    assert.equal((await safePost(`${base}/big`, {}, '{}')).body.length, 2000);
    assert.deepEqual(paths, ['/redirect', '/big']);
  } finally {
    server.close();
    delete process.env.ALLOW_PRIVATE_URLS;
  }
});
