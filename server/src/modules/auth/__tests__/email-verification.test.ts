import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../../../config/db';
import { refreshTokens } from '../../../db/schema/index';
import { resetTables, verifyEmailOf, waitForBlocked } from '../../../test/helpers';
import { MailerError } from '../mailer';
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

const HOUR = 60 * 60 * 1000;
const INVALID_TOKEN = {
  error: {
    code: 'INVALID_TOKEN',
    message: 'El link de verificación no es válido o venció. Pedí uno nuevo.',
    details: [],
  },
};

let clock: Date;
let mail: ReturnType<typeof mailbox>;
let app: ReturnType<typeof testApp>;

beforeEach(async () => {
  await resetTables();
  clock = new Date();
  mail = mailbox();
  app = testApp({ mailer: mail.mailer, now: () => clock });
});
afterEach(() => vi.restoreAllMocks());

const advance = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
};

async function signUp(body: typeof ana = ana) {
  const res = await register(app, body);
  expect(res.status).toBe(201);
  return res.body.data.accessToken as string;
}

const verify = (token: string, password = PASSWORD) =>
  post(app, 'verify-email', { token, password });
const WRONG_PASSWORD = {
  error: {
    code: 'INVALID_CREDENTIALS',
    message: 'Esa no es la contraseña de esta cuenta.',
    details: [],
  },
};
const resend = (accessToken?: string) => {
  const req = post(app, 'resend-verification');
  return accessToken ? req.set('Authorization', `Bearer ${accessToken}`) : req;
};
const courses = (accessToken: string) =>
  request(app).get('/api/v1/courses').set('Authorization', `Bearer ${accessToken}`);
const verified = async (accessToken: string) =>
  (await getMe(app, accessToken)).body.data.user.emailVerified as boolean;
const stored = async () =>
  (
    await getDb().execute<{ token_hash: string; expires_at: string }>(
      sql`select token_hash, expires_at from email_verification_tokens`,
    )
  ).rows;

describe('registro y verificación', () => {
  it('manda el link con el token en el fragmento y guarda solo su hash, por 1 hora', async () => {
    const res = await register(app);
    expect(res.status).toBe(201);
    expect(res.body.data.user.emailVerified).toBe(false);
    expect(mail.sent).toHaveLength(1);
    const [message] = mail.sent;
    expect(message!.to).toBe(ana.email);
    expect(message!.link).toMatch(
      /^http:\/\/localhost:5174\/verify-email#token=[A-Za-z0-9_-]{43}$/,
    );
    expect(message!.text).toContain(message!.link);
    expect(message!.subject).toContain('Gestora de Alumnos');
    const token = mail.tokenFor();
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(new Date(rows[0]!.expires_at).getTime()).toBe(clock.getTime() + HOUR);
    expect(res.text).not.toContain(token);
  });

  it('sin verificar no hay datos; con la contraseña entra con una sesión nueva', async () => {
    const registered = await register(app);
    const old = registered.body.data.accessToken;
    const otherDevice = cookieOf(await login(app));
    expect((await courses(old)).status).toBe(403);
    expect(await verified(old)).toBe(false);

    // Desde otro navegador, sin ninguna sesión.
    const res = await verify(mail.tokenFor());
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ email: ana.email, emailVerified: true });
    const fresh = res.body.data.accessToken;
    expect((await courses(fresh)).status).toBe(200);
    expect((await refresh(app, cookieOf(res))).status).toBe(200);

    // Nada de lo abierto antes sirve: ni renovar ni leer con el access token.
    for (const cookie of [cookieOf(registered), otherDevice]) {
      expect((await refresh(app, cookie)).status).toBe(401);
    }
    expect((await courses(old)).status).toBe(401);
    expect((await getMe(app, old)).status).toBe(401);
    expect((await login(app)).status).toBe(200);
  });

  it('el link sirve una sola vez', async () => {
    await signUp();
    const token = mail.tokenFor();
    expect((await verify(token)).status).toBe(200);
    const again = await verify(token);
    expect(again.status).toBe(400);
    expect(again.body).toEqual(INVALID_TOKEN);
  });

  it('el link sin la contraseña no verifica ni gasta nada', async () => {
    const accessToken = await signUp();
    for (const body of [{}, { password: '' }, { password: 'a'.repeat(73) }]) {
      const res = await post(app, 'verify-email', { token: mail.tokenFor(), ...body });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(await verified(accessToken)).toBe(false);
    expect((await verify(mail.tokenFor())).status).toBe(200);
  });

  it('con otra contraseña responde 401, no abre sesión y el link sigue sirviendo', async () => {
    const accessToken = await signUp();
    const token = mail.tokenFor();
    const res = await verify(token, 'no-es-la-clave');
    expect(res.status).toBe(401);
    expect(res.body).toEqual(WRONG_PASSWORD);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await verified(accessToken)).toBe(false);
    expect((await courses(accessToken)).status).toBe(403);
    expect((await verify(token)).status).toBe(200);
  });

  it('pedidos simultáneos con el mismo link: entra uno solo', async () => {
    await signUp();
    const token = mail.tokenFor();
    const results = await Promise.all(Array.from({ length: 5 }, () => verify(token)));
    expect(results.map((res) => res.status).sort()).toEqual([200, 400, 400, 400, 400]);
    expect(await getDb().select().from(refreshTokens)).toHaveLength(1);
  });

  it('una sesión que se abre a la par de la verificación no sobrevive', async () => {
    const userId = (await register(app)).body.data.user.id;
    let pending: Promise<{ status: number }> | undefined;
    // Como un ingreso a medio hacer: la cuenta tomada y su sesión todavía sin confirmar.
    await getDb().transaction(async (tx) => {
      await tx.execute(sql`select id from users where id = ${userId} for no key update`);
      await tx
        .insert(refreshTokens)
        .values({ userId, tokenHash: 'a'.repeat(64), expiresAt: new Date(Date.now() + HOUR) });
      pending = verify(mail.tokenFor()).then((res) => res);
      await waitForBlocked();
    });
    expect((await pending!).status).toBe(200);
    const sessions = await getDb().select().from(refreshTokens);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.userId).not.toBe(userId);
  });

  it('sirve hasta un segundo antes de la hora', async () => {
    await signUp();
    advance(HOUR - 1000);
    expect((await verify(mail.tokenFor())).status).toBe(200);
  });

  it('con el link vencido no prueba la contraseña: responde que el link no sirve', async () => {
    await signUp();
    advance(HOUR);
    const res = await verify(mail.tokenFor(), 'clave-equivocada');
    expect(res.status).toBe(400);
    expect(res.body).toEqual(INVALID_TOKEN);
  });

  it('a la hora ya venció y la cuenta sigue sin verificar', async () => {
    const accessToken = await signUp();
    advance(HOUR);
    const res = await verify(mail.tokenFor());
    expect(res.status).toBe(400);
    expect(res.body).toEqual(INVALID_TOKEN);
    expect(await verified(accessToken)).toBe(false);
  });

  it('cada token verifica solo su cuenta, y uno inventado o de otro uso no sirve', async () => {
    const first = await signUp();
    await signUp({ ...ana, email: 'berta@example.test' });
    await post(app, 'forgot-password', { email: ana.email });
    const resetToken = mail.tokenFor(ana.email);
    for (const token of [resetToken, 'a'.repeat(43), mail.tokenFor('berta@example.test') + 'x']) {
      expect((await verify(token)).body).toEqual(INVALID_TOKEN);
    }
    const second = await verify(mail.tokenFor('berta@example.test'));
    expect(second.body.data.user.email).toBe('berta@example.test');
    expect(await verified(first)).toBe(false);
  });

  it('si el mail no sale, la cuenta queda creada y el log no lleva email ni token', async () => {
    const logs: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args) => void logs.push(args.join(' ')));
    let link = '';
    const failing = testApp({
      mailer: async (message) => {
        link = message.link;
        throw new MailerError('Resend respondió 500');
      },
    });
    const res = await register(failing);
    expect(res.status).toBe(201);
    expect(logs.join('\n')).toContain('auth.mail.send_failed');
    for (const secret of [ana.email, link.split('#token=')[1]!]) {
      expect(logs.join('\n')).not.toContain(secret);
    }
    // Con el mail andando, el reenvío la destraba.
    expect((await resend(res.body.data.accessToken)).status).toBe(204);
    expect((await verify(mail.tokenFor())).status).toBe(200);
  });
});

describe('reenvío', () => {
  it('manda otro link y el anterior deja de servir', async () => {
    const accessToken = await signUp();
    const old = mail.tokenFor();
    expect((await resend(accessToken)).status).toBe(204);
    expect(mail.sent).toHaveLength(2);
    expect((await verify(old)).body).toEqual(INVALID_TOKEN);
    expect((await verify(mail.tokenFor())).status).toBe(200);
  });

  it('con la cuenta ya verificada no manda nada', async () => {
    const res = await register(app);
    await verifyEmailOf(res.body.data.user.id);
    expect((await resend(res.body.data.accessToken)).status).toBe(204);
    expect(mail.sent).toHaveLength(1);
  });

  it('exige sesión', async () => {
    const res = await resend();
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('si el mail no sale responde 502 sin detalles', async () => {
    const accessToken = await signUp();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = testApp({
      mailer: async () => {
        throw new MailerError('Resend respondió 500');
      },
    });
    const res = await request(failing)
      .post('/api/v1/auth/resend-verification')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(502);
    expect(res.body).toEqual({
      error: {
        code: 'MAIL_FAILED',
        message: 'No se pudo enviar el mail. Probá de nuevo en unos minutos.',
        details: [],
      },
    });
  });

  it('hasta 5 por hora por cuenta: el 6º responde 429 sin mandar', async () => {
    const first = await signUp();
    const second = await signUp({ ...ana, email: 'berta@example.test' });
    for (let i = 0; i < 5; i++) expect((await resend(first)).status).toBe(204);
    const sent = mail.sent.length;
    const limited = await resend(first);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(59 * 60);
    expect(mail.sent).toHaveLength(sent);
    expect((await resend(second)).status).toBe(204);
  });
});

describe('mails: entrada hostil', () => {
  it.each([
    { name: 'Ana\r\nBcc: otra@example.test' },
    { email: 'ana@example.test\r\nBcc: otra@example.test' },
    { email: 'ana@example.test,otra@example.test' },
    { email: 'Ana <ana@example.test>' },
  ])('rechaza %o sin crear la cuenta ni mandar nada', async (over) => {
    const res = await register(app, { ...ana, ...over });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(mail.sent).toEqual([]);
    const { rows } = await getDb().execute(sql`select 1 from users`);
    expect(rows).toEqual([]);
  });

  it('no lleva el nombre que escribió quien se registró', async () => {
    const name = 'Entrá a http://evil.example.test';
    await signUp({ ...ana, name });
    await post(app, 'forgot-password', { email: ana.email });
    expect(mail.sent).toHaveLength(2);
    for (const { subject, html, text } of mail.sent) {
      expect(`${subject}\n${html}\n${text}`).not.toContain('evil');
    }
  });
});

describe('quien registra el email de otra persona', () => {
  const HIS = 'clave-del-intruso-1';

  /** El intruso se registra con el email de Ana y guarda todo lo que le dieron. */
  async function intrude() {
    const res = await register(app, { ...ana, password: HIS });
    expect(res.status).toBe(201);
    return { accessToken: res.body.data.accessToken as string, cookie: cookieOf(res) };
  }

  /** Lo que Ana puede hacer con el link que le llegó, sin saber la contraseña de él. */
  async function anaOpensTheLink() {
    const token = mail.tokenFor();
    expect((await post(app, 'verify-email', { token })).status).toBe(400);
    expect((await verify(token, PASSWORD)).body).toEqual(WRONG_PASSWORD);
  }

  async function nothingLeft(his: { accessToken: string; cookie: string }) {
    expect((await login(app, { email: ana.email, password: HIS })).status).toBe(401);
    expect((await refresh(app, his.cookie)).status).toBe(401);
    expect((await courses(his.accessToken)).status).toBe(401);
  }

  it('no consigue que ella verifique la cuenta al abrir el link', async () => {
    const his = await intrude();
    await anaOpensTheLink();
    expect(await verified(his.accessToken)).toBe(false);
    expect((await courses(his.accessToken)).status).toBe(403);
  });

  it('pierde todo cuando ella cambia la contraseña', async () => {
    const his = await intrude();
    await anaOpensTheLink();
    expect((await post(app, 'forgot-password', { email: ana.email })).status).toBe(204);
    const res = await post(app, 'reset-password', { token: mail.tokenFor(), password: PASSWORD });
    expect(res.status).toBe(204);
    await nothingLeft(his);
    const hers = await login(app);
    expect(hers.body.data.user.emailVerified).toBe(true);
    expect((await courses(hers.body.data.accessToken)).status).toBe(200);
  });
});

describe('límites', () => {
  it('verify-email corta al pedido 21 por IP', async () => {
    for (let i = 0; i < 20; i++) expect((await verify('nada')).status).toBe(400);
    expect((await verify('nada')).status).toBe(429);
  });

  describe('contraseñas equivocadas con el link', () => {
    let proxied: ReturnType<typeof testApp>;
    let ip = 0;
    beforeEach(() => {
      vi.stubEnv('VERCEL', '1');
      proxied = testApp({ mailer: mail.mailer });
    });
    afterEach(() => vi.unstubAllEnvs());

    /** Cada intento desde otra IP. */
    const attempt = (token: string, password: string) =>
      post(proxied, 'verify-email', { token, password }).set(
        'X-Forwarded-For',
        `198.51.100.${++ip}`,
      );
    const signIn = (password: string) =>
      login(proxied, { email: ana.email, password }).set('X-Forwarded-For', `203.0.113.${++ip}`);

    it('cuentan en el mismo tope por email que los ingresos fallidos', async () => {
      await signUp();
      const token = mail.tokenFor();
      for (let i = 0; i < 15; i++) {
        expect((await signIn('no-es-la-clave')).status).toBe(401);
        expect((await attempt(token, 'no-es-la-clave')).status).toBe(401);
      }
      const limited = await attempt(token, PASSWORD);
      expect(limited.status).toBe(429);
      expect(limited.body.error.code).toBe('RATE_LIMITED');
      expect((await signIn(PASSWORD)).status).toBe(429);
      // El link no se gastó: con el contador vencido, sirve.
      await getDb().execute(sql`update rate_limits set reset_at = now() - interval '1 second'`);
      expect((await attempt(token, PASSWORD)).status).toBe(200);
    });

    it('verificar bien no cuenta, y un token que no existe no suma a ninguna cuenta', async () => {
      await signUp();
      expect((await attempt('nada', 'no-es-la-clave')).status).toBe(400);
      expect((await attempt(mail.tokenFor(), PASSWORD)).status).toBe(200);
      // El acierto se descuenta después de responder.
      await vi.waitFor(async () => {
        const { rows } = await getDb().execute<{ hits: number }>(
          sql`select hits from rate_limits where key like 'auth:login-email:%'`,
        );
        expect(rows.map(({ hits }) => hits)).toEqual([0]);
      });
    });
  });

  it('resend-verification corta al pedido 21 por IP, aunque cambie la cuenta', async () => {
    const tokens: string[] = [];
    for (let i = 0; i < 5; i++) {
      tokens.push(await signUp({ ...ana, email: `profe${i}@example.test` }));
    }
    for (let i = 0; i < 20; i++) expect((await resend(tokens[i % 5])).status).toBe(204);
    const sixth = await signUp({ ...ana, email: 'sexta@example.test' });
    expect((await resend(sixth)).status).toBe(429);
  });

  it('el registro corta al 6º pedido por el mismo email en una hora', async () => {
    await signUp();
    for (let i = 0; i < 4; i++) expect((await register(app)).status).toBe(409);
    expect((await register(app)).status).toBe(429);
    expect((await register(app, { ...ana, email: 'berta@example.test' })).status).toBe(201);
    const { rows } = await getDb().execute<{ key: string }>(
      sql`select key from rate_limits where key like 'auth:mail-%'`,
    );
    expect(rows).toHaveLength(2);
    for (const { key } of rows) expect(key).toMatch(/^auth:mail-register:[0-9a-f]{64}$/);
  });
});
