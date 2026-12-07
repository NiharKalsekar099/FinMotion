import {createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {z} from 'zod';

export const encryptedPayloadSchema = z.strictObject({
  alg: z.literal('AES-256-GCM'),
  iv: z.string().regex(/^[0-9a-f]{24}$/i),
  authTag: z.string().regex(/^[0-9a-f]{32}$/i),
  ciphertext: z.string().min(2).regex(/^[0-9a-f]+$/i),
});
export type EncryptedPayload = z.infer<typeof encryptedPayloadSchema>;

function deriveAesKey(rawSecret: string): Buffer {
  const trimmed = rawSecret?.trim() ?? '';
  if (trimmed.length < 16) {
    throw new Error('TOKEN_ENCRYPTION_KEY must be at least 16 characters.');
  }
  if (/^[0-9a-f]{64}$/i.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  return createHash('sha256').update(trimmed, 'utf8').digest();
}

export function verifyPasscode(candidate: string, expected: string): boolean {
  if (!expected || !candidate) return false;
  const a = createHash('sha256').update(candidate, 'utf8').digest();
  const b = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(a, b);
}

export function encryptSecret(plaintext: string, rawKey: string): EncryptedPayload {
  if (!plaintext) throw new Error('Cannot encrypt empty secret.');
  const key = deriveAesKey(rawKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    alg: 'AES-256-GCM',
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
    ciphertext: encrypted.toString('hex'),
  };
}

export function decryptSecret(payload: EncryptedPayload, rawKey: string): string {
  const parsed = encryptedPayloadSchema.parse(payload);
  const key = deriveAesKey(rawKey);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(parsed.iv, 'hex'));
  decipher.setAuthTag(Buffer.from(parsed.authTag, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(parsed.ciphertext, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}
