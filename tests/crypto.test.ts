import test from 'node:test';
import assert from 'node:assert/strict';
import {NextRequest} from 'next/server';
import {decryptSecret, encryptSecret, verifyPasscode} from '../src/cloud/crypto';
import {SESSION_COOKIE_NAME, SESSION_TTL_MS, signSessionCookie, verifySessionCookie} from '../src/cloud/session';
import {POST as loginHandler} from '../app/api/auth/login/route';
import {proxy} from '../proxy';

const SAMPLE_SESSION_SECRET = 'finmotion-test-session-secret-32chars!';
const SAMPLE_ENC_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

test('verifyPasscode matches exact password safely and rejects mismatches', () => {
  assert.equal(verifyPasscode('sample-test-passcode', 'sample-test-passcode'), true);
  assert.equal(verifyPasscode('sample-test-passcodX', 'sample-test-passcode'), false);
  assert.equal(verifyPasscode('sample-test-passcod', 'sample-test-passcode'), false);
  assert.equal(verifyPasscode('', 'sample-test-passcode'), false);
  assert.equal(verifyPasscode('sample-test-passcode', ''), false);
});

test('signSessionCookie and verifySessionCookie enforce HMAC integrity and expiry', async () => {
  const now = 1_796_600_000_000;
  const {token, expiresAt} = await signSessionCookie(SAMPLE_SESSION_SECRET, now);
  assert.equal(expiresAt.getTime(), now + SESSION_TTL_MS);

  assert.equal(await verifySessionCookie(token, SAMPLE_SESSION_SECRET, now + 1000), true);
  // Expired
  assert.equal(await verifySessionCookie(token, SAMPLE_SESSION_SECRET, now + SESSION_TTL_MS), false);
  // Wrong secret
  assert.equal(await verifySessionCookie(token, 'another-secret-that-is-at-least-16-chars', now + 1000), false);
  // Tampered expiry timestamp
  const [issued, , sig] = token.split('.');
  const tampered = `${issued}.${now + SESSION_TTL_MS * 2}.${sig}`;
  assert.equal(await verifySessionCookie(tampered, SAMPLE_SESSION_SECRET, now + 1000), false);
  // Malformed values
  assert.equal(await verifySessionCookie('', SAMPLE_SESSION_SECRET, now), false);
  assert.equal(await verifySessionCookie('not-a-token', SAMPLE_SESSION_SECRET, now), false);
});

test('encryptSecret and decryptSecret roundtrip AES-256-GCM and reject tampering', () => {
  const original = 'IGQWRPa19283749182374_long_lived_instagram_token';
  const encrypted = encryptSecret(original, SAMPLE_ENC_KEY);
  assert.equal(encrypted.alg, 'AES-256-GCM');
  assert.notEqual(encrypted.ciphertext, original);

  const decrypted = decryptSecret(encrypted, SAMPLE_ENC_KEY);
  assert.equal(decrypted, original);

  // Flipping one bit in authTag or ciphertext must throw
  const badTag = {
    ...encrypted,
    authTag: (encrypted.authTag.startsWith('0') ? '1' : '0') + encrypted.authTag.slice(1),
  };
  assert.throws(() => decryptSecret(badTag, SAMPLE_ENC_KEY));

  const badCipher = {
    ...encrypted,
    ciphertext: (encrypted.ciphertext.startsWith('0') ? '1' : '0') + encrypted.ciphertext.slice(1),
  };
  assert.throws(() => decryptSecret(badCipher, SAMPLE_ENC_KEY));
});

test('login route and proxy guard enforce STUDIO_PASSWORD and 30d session cookie', async () => {
  const prevPass = process.env.STUDIO_PASSWORD;
  const prevSec = process.env.SESSION_SECRET;
  process.env.STUDIO_PASSWORD = 'sample-test-passcode';
  process.env.SESSION_SECRET = SAMPLE_SESSION_SECRET;

  try {
    // 1. Unauthenticated browser request to / redirects to /login
    const unauthPage = await proxy(new NextRequest('http://localhost:3000/'));
    assert.equal(unauthPage.status, 307);
    assert.equal(unauthPage.headers.get('location'), 'http://localhost:3000/login');

    // 2. Unauthenticated API request returns 401 UNAUTHORIZED JSON
    const unauthApi = await proxy(new NextRequest('http://localhost:3000/api/projects'));
    assert.equal(unauthApi.status, 401);
    const errJson = (await unauthApi.json()) as {error: {code: string}};
    assert.equal(errJson.error.code, 'UNAUTHORIZED');

    // 3. Wrong password rejected with 401
    const badLogin = await loginHandler(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({password: 'wrongpass'}),
      }),
    );
    assert.equal(badLogin.status, 401);

    // 4. Correct password issues HttpOnly cookie that unlocks / and redirects /login -> /
    const goodLogin = await loginHandler(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({password: 'sample-test-passcode'}),
      }),
    );
    assert.equal(goodLogin.status, 200);
    const setCookie = goodLogin.headers.get('set-cookie') ?? '';
    assert.match(setCookie, new RegExp(`${SESSION_COOKIE_NAME}=`));
    assert.match(setCookie, /HttpOnly/i);
    const tokenMatch = setCookie.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
    assert.ok(tokenMatch?.[1]);

    const authedReq = new NextRequest('http://localhost:3000/', {
      headers: {cookie: `${SESSION_COOKIE_NAME}=${tokenMatch[1]}`},
    });
    const authedRes = await proxy(authedReq);
    assert.equal(authedRes.status, 200);

    const loginWhileAuthed = await proxy(
      new NextRequest('http://localhost:3000/login', {
        headers: {cookie: `${SESSION_COOKIE_NAME}=${tokenMatch[1]}`},
      }),
    );
    assert.equal(loginWhileAuthed.status, 307);
    assert.equal(loginWhileAuthed.headers.get('location'), 'http://localhost:3000/');
  } finally {
    if (prevPass === undefined) delete process.env.STUDIO_PASSWORD;
    else process.env.STUDIO_PASSWORD = prevPass;
    if (prevSec === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSec;
  }
});
