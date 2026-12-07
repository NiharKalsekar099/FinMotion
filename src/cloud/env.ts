import {createHash} from 'node:crypto';

export function getStudioAuthConfig(env: NodeJS.ProcessEnv = process.env): {
  password: string;
  sessionSecret: string;
  tokenEncryptionKey: string;
} {
  const password = env.STUDIO_PASSWORD?.trim() ?? '';
  if (!password) {
    throw new Error('Missing STUDIO_PASSWORD in environment.');
  }

  let sessionSecret = env.SESSION_SECRET?.trim() ?? '';
  if (!sessionSecret) {
    if (env.NODE_ENV === 'production' && env.VERCEL) {
      throw new Error('Missing SESSION_SECRET in production environment.');
    }
    sessionSecret = createHash('sha256').update(`finmotion-dev-session:${password}`).digest('hex');
  }

  let tokenEncryptionKey = env.TOKEN_ENCRYPTION_KEY?.trim() ?? '';
  if (!tokenEncryptionKey) {
    if (env.NODE_ENV === 'production' && env.VERCEL) {
      throw new Error('Missing TOKEN_ENCRYPTION_KEY in production environment.');
    }
    tokenEncryptionKey = createHash('sha256').update(`finmotion-dev-token-key:${password}`).digest('hex');
  }

  return {password, sessionSecret, tokenEncryptionKey};
}
