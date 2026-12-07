import {NextResponse} from 'next/server';
import {z} from 'zod';
import {verifyPasscode} from '../../../../src/cloud/crypto';
import {getStudioAuthConfig} from '../../../../src/cloud/env';
import {SESSION_COOKIE_NAME, SESSION_TTL_MS, signSessionCookie} from '../../../../src/cloud/session';

const loginSchema = z.strictObject({
  password: z.string().min(1).max(256),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {error: {code: 'INVALID_INPUT', message: 'Expected JSON body with password.', retryable: false}},
      {status: 400},
    );
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {error: {code: 'INVALID_INPUT', message: 'Please enter your studio passcode.', retryable: true}},
      {status: 400},
    );
  }

  let config: ReturnType<typeof getStudioAuthConfig>;
  try {
    config = getStudioAuthConfig();
  } catch (err) {
    return NextResponse.json(
      {error: {code: 'AUTH_NOT_CONFIGURED', message: (err as Error).message, retryable: false}},
      {status: 500},
    );
  }

  if (!verifyPasscode(parsed.data.password, config.password)) {
    return NextResponse.json(
      {error: {code: 'INVALID_PASSWORD', message: 'Incorrect studio passcode.', retryable: true}},
      {status: 401},
    );
  }

  const {token, expiresAt} = await signSessionCookie(config.sessionSecret);
  const response = NextResponse.json({
    authenticated: true,
    expiresAt: expiresAt.toISOString(),
  });

  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });

  return response;
}
