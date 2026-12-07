import type { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // the live stream reconnects when this expires

async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { API_URL, HOOKRELAY_API_KEY } = process.env;
  if (!API_URL || !HOOKRELAY_API_KEY) return new Response('API_URL or HOOKRELAY_API_KEY is not set', { status: 500 });

  // Browsers resend Basic auth on cross-site requests, so writes must be same-origin (CSRF).
  if (req.method !== 'GET') {
    const origin = req.headers.get('origin');
    if (!origin || !URL.canParse(origin) || new URL(origin).host !== req.headers.get('host')) {
      return new Response('Cross-origin request refused', { status: 403 });
    }
  }

  const { path } = await ctx.params;
  if (path.some((p) => p === '.' || p === '..')) return new Response('Bad path', { status: 400 });

  const body = req.method === 'GET' ? '' : await req.text();
  const headers: Record<string, string> = { Authorization: `Bearer ${HOOKRELAY_API_KEY}` };
  if (body) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${API_URL}/api/${path.map(encodeURIComponent).join('/')}${req.nextUrl.search}`, {
    method: req.method,
    headers,
    body: body || undefined,
    cache: 'no-store',
    redirect: 'manual',
    signal: req.signal,
  });

  return new Response(res.body, {
    status: res.status,
    headers: {
      'Content-Type': res.headers.get('content-type') ?? 'application/json',
      'Cache-Control': 'no-store, no-transform',
    },
  });
}

export { proxy as GET, proxy as POST, proxy as PATCH, proxy as DELETE };
