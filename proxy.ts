import {NextRequest, NextResponse} from 'next/server';
import {SESSION_COOKIE_NAME, verifySessionCookie} from './src/cloud/session';

async function deriveFallbackSecret(password: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`finmotion-dev-session:${password}`),
  );
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

export async function proxy(request: NextRequest) {
  const {pathname} = request.nextUrl;

  if (
    pathname.startsWith('/_next') ||
    pathname === '/favicon.ico' ||
    pathname.startsWith('/api/auth/')
  ) {
    return NextResponse.next();
  }

  const password = process.env.STUDIO_PASSWORD?.trim() ?? '';
  if (!password) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        {error: {code: 'AUTH_NOT_CONFIGURED', message: 'Set STUDIO_PASSWORD in .env to access FinMotion Studio.', retryable: false}},
        {status: 500},
      );
    }
    if (pathname !== '/login') {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    return NextResponse.next();
  }

  const secret = process.env.SESSION_SECRET?.trim() || (await deriveFallbackSecret(password));
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const isAuthenticated = await verifySessionCookie(token, secret);

  if (pathname === '/login') {
    if (isAuthenticated) {
      return NextResponse.redirect(new URL('/', request.url));
    }
    return NextResponse.next();
  }

  if (!isAuthenticated) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        {error: {code: 'UNAUTHORIZED', message: 'Studio session required. Please sign in.', retryable: false}},
        {status: 401},
      );
    }
    const loginUrl = new URL('/login', request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
