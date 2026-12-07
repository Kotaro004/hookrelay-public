import { lookup as dnsLookup } from 'node:dns';
import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

// Endpoint URLs are user input and this server calls them: without these checks
// anyone could reach internal services or cloud metadata (SSRF).

export class UnsafeUrlError extends Error {}

const blockedV4 = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blockedV4.addSubnet(net, prefix, 'ipv4');

// IPv6 is an allow list: only global unicast, minus ranges that tunnel IPv4.
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const blockedV6 = new BlockList();
blockedV6.addSubnet('2001::', 32, 'ipv6');
blockedV6.addSubnet('2001:db8::', 32, 'ipv6');
blockedV6.addSubnet('2002::', 16, 'ipv6');

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blockedV4.check(address, 'ipv4');
  if (family === 6) return globalV6.check(address, 'ipv6') && !blockedV6.check(address, 'ipv6');
  return false;
}

// Local development only: lets you deliver to http://localhost.
const allowPrivate = () => process.env.NODE_ENV !== 'production' && process.env.ALLOW_PRIVATE_URLS === 'true';

const hostOf = (url: URL) => url.hostname.replace(/^\[|\]$/g, '');

function parseUrl(raw: string): URL {
  let url: URL;
  try { url = new URL(raw); } catch { throw new UnsafeUrlError('Invalid URL'); }
  if (url.protocol !== 'https:' && !(allowPrivate() && url.protocol === 'http:')) {
    throw new UnsafeUrlError('Only https URLs are allowed');
  }
  if (url.username || url.password) throw new UnsafeUrlError('Credentials in the URL are not allowed');
  const host = hostOf(url);
  if (!allowPrivate() && isIP(host) && !isPublicAddress(host)) {
    throw new UnsafeUrlError('URL points to a private or reserved address');
  }
  return url;
}

/** Early feedback when an endpoint is saved. The binding check happens on connect. */
export async function assertSafeUrl(raw: string): Promise<void> {
  const url = parseUrl(raw);
  if (allowPrivate()) return;
  const addresses = await lookup(hostOf(url), { all: true }).catch(() => {
    throw new UnsafeUrlError('Hostname does not resolve');
  });
  if (addresses.some((a) => !isPublicAddress(a.address))) {
    throw new UnsafeUrlError('URL points to a private or reserved address');
  }
}

// Validates the very addresses the socket will use, so DNS rebinding cannot
// swap them between the check and the connection.
const guardedLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 4);
    if (!allowPrivate() && addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(new UnsafeUrlError('URL points to a private or reserved address'), '', 4);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

/** POST that never follows redirects, has a total deadline and caps the response. */
export async function safePost(
  raw: string,
  headers: Record<string, string>,
  body: string,
  { timeoutMs = 10_000, maxResponseBytes = 2000 } = {},
): Promise<{ status: number; body: string }> {
  const url = parseUrl(raw);
  const transport = url.protocol === 'https:' ? https : http;

  return new Promise((resolve, reject) => {
    const req = transport.request(url, {
      method: 'POST',
      headers: { ...headers, 'Content-Length': String(Buffer.byteLength(body)) },
      lookup: guardedLookup,
      agent: false,
      signal: AbortSignal.timeout(timeoutMs),
    }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve({
          status: res.statusCode ?? 0,
          // Postgres text columns reject NUL characters.
          body: Buffer.concat(chunks).toString('utf8').replaceAll('\u0000', ''),
        });
      };
      res.on('data', (value: Buffer | Uint8Array) => {
        const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
        const remaining = Math.max(0, maxResponseBytes - size);
        if (remaining > 0) chunks.push(chunk.subarray(0, remaining));
        size += chunk.length;
        if (size >= maxResponseBytes) {
          finish();
          res.destroy();
        }
      });
      res.on('end', finish);
      res.on('error', (error) => { if (!settled) { settled = true; reject(error); } });
    });
    req.on('error', reject);
    req.end(body);
  });
}
