import { sql } from 'drizzle-orm';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, UnsecuredJWT } from 'jose';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../../../config/db';
import { courses, users } from '../../../db/schema/index';
import { resetTables } from '../../../test/helpers';
import {
  ana,
  cookieOf,
  getMe,
  login,
  mailbox,
  PASSWORD,
  post,
  refresh,
  register,
  testApp,
} from './http';

const CLIENT_ID = 'cliente-inventado.apps.googleusercontent.com';
const REJECTED = {
  error: {
    code: 'GOOGLE_REJECTED',
    message: 'No se pudo iniciar sesión con Google. Recargá la página y probá de nuevo.',
    details: [],
  },
};

type Keys = Awaited<ReturnType<typeof generateKeyPair>>;
let keys: Keys;
let otherKeys: Keys;
let jwks: ReturnType<typeof createLocalJWKSet>;
let mail: ReturnType<typeof mailbox>;
let app: ReturnType<typeof testApp>;

beforeAll(async () => {
  keys = await generateKeyPair('RS256', { extractable: true });
  otherKeys = await generateKeyPair('RS256');
  jwks = createLocalJWKSet({ keys: [{ ...(await exportJWK(keys.publicKey)), alg: 'RS256' }] });
});

beforeEach(async () => {
  await resetTables();
  mail = mailbox();
  app = testApp({ mailer: mail.mailer, google: { clientId: CLIENT_ID, jwks } });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const nonceCookieOf = (res: { headers: Record<string, unknown> }) =>
  (res.headers['set-cookie'] as string[] | undefined)?.find((each) =>
    each.startsWith('google_nonce='),
  ) ?? '';

/** Como el navegador al abrir el ingreso: recibe el nonce y la cookie que lo ata a él. */
async function visit() {
  const res = await request(app).get('/api/v1/auth/config');
  return {
    nonce: res.body.data.google.nonce as string,
    cookie: nonceCookieOf(res).split(';')[0]!,
  };
}

interface Claims {
  sub?: string;
  email?: unknown;
  email_verified?: unknown;
  name?: string;
  nonce?: string;
}

interface Signing {
  key?: Keys['privateKey'] | Uint8Array;
  alg?: string;
  issuer?: string;
  audience?: string;
  expires?: string | number | null;
}

function idToken(claims: Claims, signing: Signing = {}) {
  const {
    key = keys.privateKey,
    alg = 'RS256',
    issuer = 'https://accounts.google.com',
    audience = CLIENT_ID,
    expires = '1h',
  } = signing;
  const jwt = new SignJWT({
    sub: 'google-123',
    email: ana.email,
    email_verified: true,
    name: 'Ana de Google',
    ...claims,
  })
    .setProtectedHeader({ alg })
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt();
  if (expires !== null) jwt.setExpirationTime(expires);
  return jwt.sign(key);
}

const send = (credential: string, cookie?: string) => {
  const req = post(app, 'google', { credential });
  return cookie ? req.set('Cookie', cookie) : req;
};

async function signInWithGoogle(claims: Claims = {}) {
  const { nonce, cookie } = await visit();
  return send(await idToken({ nonce, ...claims }), cookie);
}

const getCourses = (accessToken: string) =>
  request(app).get('/api/v1/courses').set('Authorization', `Bearer ${accessToken}`);
const accounts = () => getDb().select().from(users);

describe('GET /auth/config con Google', () => {
  it('da el client id y un nonce atado a una cookie que el JavaScript no ve', async () => {
    const res = await request(app).get('/api/v1/auth/config');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: {
        register: true,
        passwordReset: true,
        google: { clientId: CLIENT_ID, nonce: expect.stringMatching(/^[0-9a-f]{64}$/) },
      },
    });
    const cookie = nonceCookieOf(res);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/api/v1/auth');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).not.toContain('Secure');
    // La cookie guarda un secreto del que sale el nonce, no el nonce: quien roba un token no puede
    // fabricarla.
    expect(cookie).not.toContain(res.body.data.google.nonce);
  });

  it('en producción las cookies son Secure', async () => {
    vi.stubEnv('VERCEL', '1');
    const res = await request(app).get('/api/v1/auth/config');
    expect(nonceCookieOf(res)).toContain('Secure');
  });

  it('con la cookie puesta, otra pestaña recibe el mismo nonce', async () => {
    const first = await visit();
    const again = await request(app).get('/api/v1/auth/config').set('Cookie', first.cookie);
    expect(again.body.data.google.nonce).toBe(first.nonce);
  });

  it('sin Google configurado no hay botón y la ruta responde 503', async () => {
    const without = testApp();
    const res = await request(without).get('/api/v1/auth/config');
    expect(res.body.data.google).toBeNull();
    expect(res.headers['set-cookie']).toBeUndefined();
    const signIn = await post(without, 'google', { credential: 'a.b.c' });
    expect(signIn.status).toBe(503);
    expect(signIn.body.error).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      message: 'El ingreso con Google todavía no está disponible.',
    });
  });
});

describe('POST /auth/google', () => {
  it('crea la cuenta verificada, sin contraseña, y abre la sesión', async () => {
    const res = await signInWithGoogle();
    expect(res.status).toBe(200);
    expect(res.body.data.user).toEqual({
      id: expect.any(String),
      email: ana.email,
      name: 'Ana de Google',
      emailVerified: true,
      theme: 'light',
      accentColor: null,
    });
    expect((await refresh(app, cookieOf(res))).status).toBe(200);
    expect((await getCourses(res.body.data.accessToken)).status).toBe(200);
    expect(await accounts()).toMatchObject([{ googleId: 'google-123', passwordHash: null }]);
    expect((await login(app)).status).toBe(401);
    // La cookie del nonce se gasta.
    expect(nonceCookieOf(res)).toContain('Expires=Thu, 01 Jan 1970');
    expect(mail.sent).toEqual([]);
  });

  it('después entra por su id de Google, aunque cambie el email', async () => {
    const first = await signInWithGoogle();
    const again = await signInWithGoogle({ email: 'nuevo@example.test' });
    expect(again.status).toBe(200);
    expect(again.body.data.user.id).toBe(first.body.data.user.id);
    expect(again.body.data.user.email).toBe(ana.email);
    expect(await accounts()).toHaveLength(1);
  });

  it('acepta el otro nombre del emisor y el email en mayúsculas', async () => {
    const { nonce, cookie } = await visit();
    const token = await idToken(
      { nonce, email: 'ANA@Example.test' },
      { issuer: 'accounts.google.com' },
    );
    const res = await send(token, cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(ana.email);
  });

  it.each(['Ana\r\nBcc: otra@example.test', '   ', 'a'.repeat(121), 'Ana\u202e'])(
    'un nombre que no se admite (%j) se reemplaza por el del email',
    async (name) => {
      const res = await signInWithGoogle({ name });
      expect(res.status).toBe(200);
      expect(res.body.data.user.name).toBe('ana');
    },
  );

  it.each<[string, Claims, () => Signing]>([
    ['firmado con otra clave', {}, () => ({ key: otherKeys.privateKey })],
    ['firmado HS256', {}, () => ({ alg: 'HS256', key: new TextEncoder().encode('x'.repeat(32)) })],
    ['vencido', {}, () => ({ expires: Math.floor(Date.now() / 1000) - 10 })],
    ['sin vencimiento', {}, () => ({ expires: null })],
    ['para otra app', {}, () => ({ audience: 'otra-app.apps.googleusercontent.com' })],
    ['de otro emisor', {}, () => ({ issuer: 'https://accounts.evil.test' })],
    ['con el email sin verificar', { email_verified: false }, () => ({})],
    ['con email_verified como texto', { email_verified: 'true' }, () => ({})],
    ['sin email', { email: undefined }, () => ({})],
    ['con otro nonce', { nonce: 'f'.repeat(64) }, () => ({})],
    ['sin nonce', { nonce: undefined }, () => ({})],
  ])('rechaza un token %s sin crear nada', async (_case, claims, signing) => {
    const { nonce, cookie } = await visit();
    const res = await send(await idToken({ nonce, ...claims }, signing()), cookie);
    expect(res.status).toBe(401);
    expect(res.body).toEqual(REJECTED);
    expect(cookieOf(res)).toBe('');
    expect(await accounts()).toEqual([]);
  });

  it('rechaza un token sin firma y un texto cualquiera', async () => {
    const { nonce, cookie } = await visit();
    const unsigned = new UnsecuredJWT({
      sub: 'google-123',
      email: ana.email,
      email_verified: true,
      nonce,
    })
      .setIssuer('https://accounts.google.com')
      .setAudience(CLIENT_ID)
      .setExpirationTime('1h')
      .encode();
    for (const credential of [unsigned, 'no-es-un-token']) {
      expect((await send(credential, cookie)).body).toEqual(REJECTED);
    }
    expect(await accounts()).toEqual([]);
  });

  it('un token robado no sirve en otro navegador', async () => {
    const victim = await visit();
    const attacker = await visit();
    const stolen = await idToken({ nonce: victim.nonce });
    // Sin cookie, con la suya y con una fabricada con el nonce que se lee del token.
    for (const cookie of [undefined, attacker.cookie, `google_nonce=${victim.nonce}`]) {
      const res = await send(stolen, cookie);
      expect(res.status).toBe(401);
      expect(res.body).toEqual(REJECTED);
    }
    expect(await accounts()).toEqual([]);
    expect((await send(stolen, victim.cookie)).status).toBe(200);
  });

  it('no escribe el token en los logs', async () => {
    const logs: string[] = [];
    for (const method of ['log', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => void logs.push(args.join(' ')));
    }
    const { nonce, cookie } = await visit();
    const token = await idToken({ nonce }, { audience: 'otra' });
    await send(token, cookie);
    expect(logs.join('\n')).toContain('auth.google.rejected');
    for (const secret of [token, ana.email]) expect(logs.join('\n')).not.toContain(secret);
  });

  it('corta al pedido 21 por IP', async () => {
    for (let i = 0; i < 20; i++) expect((await send('nada')).status).toBe(401);
    expect((await send('nada')).status).toBe(429);
  });

  it('dos primeros ingresos a la vez dejan una sola cuenta', async () => {
    const { nonce, cookie } = await visit();
    const token = await idToken({ nonce });
    const results = await Promise.all(Array.from({ length: 4 }, () => send(token, cookie)));
    expect(results.map((res) => res.status)).toEqual([200, 200, 200, 200]);
    expect(new Set(results.map((res) => res.body.data.user.id)).size).toBe(1);
    expect(await accounts()).toHaveLength(1);
  });
});

describe('cuentas que ya existen', () => {
  it('a una verificada la enlaza por email y conserva contraseña y sesiones', async () => {
    await register(app);
    const verified = await post(app, 'verify-email', {
      token: mail.tokenFor(),
      password: PASSWORD,
    });

    const res = await signInWithGoogle();
    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe(verified.body.data.user.id);
    expect(res.body.data.user.name).toBe(ana.name);
    expect((await refresh(app, cookieOf(verified))).status).toBe(200);
    expect((await login(app)).status).toBe(200);
    expect((await getMe(app, verified.body.data.accessToken)).status).toBe(200);
  });

  it('quien registró primero el email de otra persona no se queda con nada', async () => {
    const intruder = await register(app, { ...ana, name: 'Intrusa Inventada' });
    const stolen = intruder.body.data.accessToken as string;
    const verificationToken = mail.tokenFor();
    await post(app, 'forgot-password', { email: ana.email });
    const resetToken = mail.tokenFor();
    // La dueña abrió el link de verificación: sin la contraseña de la intrusa no pasa nada.
    const opened = await post(app, 'verify-email', {
      token: verificationToken,
      password: 'la-clave-de-la-duena',
    });
    expect(opened.status).toBe(401);
    expect((await getCourses(stolen)).status).toBe(403);

    const owner = await signInWithGoogle();
    expect(owner.status).toBe(200);
    expect(owner.body.data.user).toMatchObject({ emailVerified: true, name: 'Ana de Google' });

    expect((await login(app)).status).toBe(401);
    expect((await refresh(app, cookieOf(intruder))).status).toBe(401);
    expect((await getMe(app, stolen)).status).toBe(401);
    expect((await getCourses(stolen)).status).toBe(401);
    const late = await post(app, 'verify-email', {
      token: verificationToken,
      password: PASSWORD,
    });
    expect(late.body.error.code).toBe('INVALID_TOKEN');
    const reset = await post(app, 'reset-password', {
      token: resetToken,
      password: 'clave-de-la-intrusa',
    });
    expect(reset.status).toBe(400);
    expect((await getCourses(owner.body.data.accessToken)).status).toBe(200);
    expect(await accounts()).toHaveLength(1);
  });

  it('varios ingresos a la vez sobre una sin verificar terminan en la misma cuenta', async () => {
    await register(app);
    const { nonce, cookie } = await visit();
    const token = await idToken({ nonce });
    const results = await Promise.all(Array.from({ length: 4 }, () => send(token, cookie)));
    expect(results.map((res) => res.status)).toEqual([200, 200, 200, 200]);
    expect(new Set(results.map((res) => res.body.data.user.id)).size).toBe(1);
    expect(await accounts()).toHaveLength(1);
  });

  it('una sin verificar que ya tenía cursos los conserva', async () => {
    const registered = await register(app);
    await getDb().insert(courses).values({
      userId: registered.body.data.user.id,
      school: 'Colegio Inventado',
      gradeDivision: '3° B',
      schoolYear: 2027,
      color: '#336699',
      icon: 'leaf',
    });
    const res = await signInWithGoogle();
    const list = await getCourses(res.body.data.accessToken);
    expect(list.body.data.courses).toMatchObject([{ school: 'Colegio Inventado' }]);
  });

  it('un email ya enlazado a otra cuenta de Google no se vuelve a enlazar', async () => {
    await signInWithGoogle();
    const before = await accounts();
    const res = await signInWithGoogle({ sub: 'google-de-otra' });
    expect(res.status).toBe(401);
    expect(res.body).toEqual(REJECTED);
    expect(await accounts()).toEqual(before);
    const { rows } = await getDb().execute(sql`select 1 from refresh_tokens`);
    expect(rows).toHaveLength(1);
  });
});
