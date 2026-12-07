import {cookies} from 'next/headers';
import {NextResponse} from 'next/server';
import {getStudioAuthConfig} from '../../../../src/cloud/env';
import {SESSION_COOKIE_NAME, verifySessionCookie} from '../../../../src/cloud/session';

export async function GET() {
  let sessionSecret: string;
  try {
    sessionSecret = getStudioAuthConfig().sessionSecret;
  } catch {
    return NextResponse.json({authenticated: false, configured: false});
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const authenticated = await verifySessionCookie(token, sessionSecret);
  return NextResponse.json({authenticated, configured: true});
}
