import {NextResponse} from 'next/server';
import {SESSION_COOKIE_NAME} from '../../../../src/cloud/session';

export async function POST() {
  const response = NextResponse.json({authenticated: false});
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    path: '/',
    maxAge: 0,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
  return response;
}
