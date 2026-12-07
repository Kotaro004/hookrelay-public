import { NextResponse, type NextRequest } from 'next/server';

// The dashboard acts with a real API key, so every page and proxy call needs a password.
export function middleware(req: NextRequest) {
  const password = process.env.DASHBOARD_PASSWORD;
  const [scheme, encoded] = (req.headers.get('authorization') ?? '').split(' ');
  if (password && scheme === 'Basic' && encoded) {
    try {
      const decoded = atob(encoded);
      if (decoded.slice(decoded.indexOf(':') + 1) === password) return NextResponse.next();
    } catch { /* malformed header */ }
  }
  return new NextResponse('Authentication required', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="Hookrelay"' },
  });
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
