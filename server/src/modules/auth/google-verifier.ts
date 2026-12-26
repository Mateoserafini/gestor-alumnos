import { loginInputSchema, registerInputSchema } from '@gestora/shared/auth';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';

export interface GoogleIdentity {
  googleId: string;
  email: string;
  name: string;
  nonce: string;
}

export type GoogleVerifier = (idToken: string) => Promise<GoogleIdentity>;

const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const JWKS_URL = new URL('https://www.googleapis.com/oauth2/v3/certs');

const claimsSchema = z.object({
  sub: z.string().min(1).max(255),
  email: loginInputSchema.shape.email,
  email_verified: z.literal(true),
  nonce: z.string(),
  name: z.unknown().optional(),
});

/** Verifica firma, emisor, audiencia y vencimiento del ID token con las claves públicas de Google. */
export function createGoogleVerifier({
  clientId,
  jwks = createRemoteJWKSet(JWKS_URL),
}: {
  clientId: string;
  jwks?: JWTVerifyGetKey;
}): GoogleVerifier {
  return async (idToken) => {
    const { payload } = await jwtVerify(idToken, jwks, {
      issuer: ISSUERS,
      audience: clientId,
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
    });
    const { sub, email, nonce, name } = claimsSchema.parse(payload);
    // El nombre pasa las mismas reglas que el del registro; si no, sale del email.
    const named = registerInputSchema.shape.name.safeParse(name);
    return {
      googleId: sub,
      email,
      name: named.success ? named.data : email.split('@')[0]!.slice(0, 120),
      nonce,
    };
  };
}
