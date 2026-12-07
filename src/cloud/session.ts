export const SESSION_COOKIE_NAME = 'finmotion_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const encoder = new TextEncoder();

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  if (!secret || secret.trim().length < 16) {
    throw new Error('SESSION_SECRET must be at least 16 characters.');
  }
  return globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    {name: 'HMAC', hash: 'SHA-256'},
    false,
    ['sign', 'verify'],
  );
}

export async function signSessionCookie(secret: string, nowMs = Date.now()): Promise<{token: string; expiresAt: Date}> {
  const expiresAtMs = nowMs + SESSION_TTL_MS;
  const payload = `${nowMs}.${expiresAtMs}`;
  const key = await importHmacKey(secret);
  const sig = new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(payload)));
  return {
    token: `${payload}.${toHex(sig)}`,
    expiresAt: new Date(expiresAtMs),
  };
}

export async function verifySessionCookie(token: string | undefined | null, secret: string, nowMs = Date.now()): Promise<boolean> {
  if (!token || !secret || secret.trim().length < 16) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [issuedRaw, expiresRaw, sigHex] = parts;
  if (!/^\d+$/.test(issuedRaw) || !/^\d+$/.test(expiresRaw)) return false;

  const issuedAtMs = Number(issuedRaw);
  const expiresAtMs = Number(expiresRaw);
  if (!Number.isSafeInteger(issuedAtMs) || !Number.isSafeInteger(expiresAtMs)) return false;
  if (expiresAtMs <= nowMs || expiresAtMs <= issuedAtMs) return false;

  const sigBytes = fromHex(sigHex);
  if (!sigBytes || sigBytes.length !== 32) return false;

  try {
    const key = await importHmacKey(secret);
    const sigBuffer = new Uint8Array(sigBytes).buffer;
    return await globalThis.crypto.subtle.verify('HMAC', key, sigBuffer, encoder.encode(`${issuedRaw}.${expiresRaw}`));
  } catch {
    return false;
  }
}
