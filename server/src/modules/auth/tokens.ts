import { createHash, randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { getEnv } from '../../config/env';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

type TokenKind = 'access' | 'refresh';

function secretFor(kind: TokenKind): Uint8Array {
  const env = getEnv();
  return new TextEncoder().encode(
    kind === 'access' ? env.JWT_ACCESS_SECRET : env.JWT_REFRESH_SECRET,
  );
}

function sign(kind: TokenKind, userId: string, ttlSeconds: number, now: Date): Promise<string> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  return new SignJWT({ typ: kind })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setJti(randomUUID())
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + ttlSeconds)
    .sign(secretFor(kind));
}

async function verify(kind: TokenKind, token: string): Promise<string> {
  const { payload } = await jwtVerify(token, secretFor(kind), { algorithms: ['HS256'] });
  if (payload.typ !== kind || typeof payload.sub !== 'string') {
    throw new Error('Invalid token type');
  }
  return payload.sub;
}

export const signAccessToken = (userId: string) =>
  sign('access', userId, ACCESS_TOKEN_TTL_SECONDS, new Date());

export const verifyAccessToken = (token: string) => verify('access', token);

export async function signRefreshToken(userId: string, now: Date) {
  const token = await sign('refresh', userId, REFRESH_TOKEN_TTL_SECONDS, now);
  return { token, expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000) };
}

export const verifyRefreshToken = (token: string) => verify('refresh', token);

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
