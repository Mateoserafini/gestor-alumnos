import { createHash } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../../../config/db';
import { refreshTokens, users } from '../../../db/schema/index';
import { resetTables, verifyEmailOf, waitForBlocked } from '../../../test/helpers';
import { FORGOT_RESPONSE_MS } from '../email.service';
import { MAIL_TIMEOUT_MS, MailerError } from '../mailer';
import { ana, cookieOf, getMe, login, mailbox, post, refresh, register, testApp } from './http';

const HALF_HOUR = 30 * 60 * 1000;
const NEW_PASSWORD = 'clave-nueva-inventada';
const INVALID_TOKEN = {
  error: {
    code: 'INVALID_TOKEN',
    message: 'El link para cambiar la contraseña no es válido o venció. Pedí uno nuevo.',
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
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const advance = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
};

/** Cuenta con contraseña y el email verificado. */
async function teacher(body: typeof ana = ana) {
  const res = await register(app, body);
  expect(res.status).toBe(201);
  await verifyEmailOf(res.body.data.user.id);
  return {
    id: res.body.data.user.id as string,
    accessToken: res.body.data.accessToken as string,
    cookie: cookieOf(res),
  };
}

const forgot = (email = ana.email, target = app) => post(target, 'forgot-password', { email });
const reset = (token: string, password = NEW_PASSWORD) =>
  post(app, 'reset-password', { token, password });
const signIn = (password: string, email = ana.email) => login(app, { email, password });
const stored = async () =>
  (
    await getDb().execute<{ token_hash: string; expires_at: string }>(
      sql`select token_hash, expires_at from password_reset_tokens`,
    )
  ).rows;

describe('pedir el link', () => {
  it('responde lo mismo exista o no la cuenta, y solo le escribe a la que existe', async () => {
    await teacher();
    await register(app, { ...ana, email: 'sinverificar@example.test' });
    await getDb()
      .insert(users)
      .values({ email: 'google@example.test', name: 'Solo Google', emailVerified: true });
    mail.sent.length = 0;

    const emails = [
      ana.email,
      'sinverificar@example.test',
      'google@example.test',
      'nadie@example.test',
    ];
    for (const email of emails) {
      const res = await forgot(email);
      expect(res.status, email).toBe(204);
      expect(res.text).toBe('');
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    expect(mail.sent.map((message) => message.to)).toEqual(emails.slice(0, 3));
  });

  it('el link lleva el token en el fragmento, se guarda su hash y dura 30 minutos', async () => {
    await teacher();
    expect((await forgot('  ANA@Example.TEST ')).status).toBe(204);
    const message = mail.sent.at(-1)!;
    expect(message.link).toMatch(
      /^http:\/\/localhost:5174\/reset-password#token=[A-Za-z0-9_-]{43}$/,
    );
    expect(message.text).toContain('30 minutos');
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash).toBe(createHash('sha256').update(mail.tokenFor()).digest('hex'));
    expect(new Date(rows[0]!.expires_at).getTime()).toBe(clock.getTime() + HALF_HOUR);
  });

  it('si el mail no sale responde igual y el log no lleva email ni token', async () => {
    await teacher();
    const logs: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args) => void logs.push(args.join(' ')));
    let link = '';
    const failing = testApp({
      mailer: async (message) => {
        link = message.link;
        throw new MailerError('Resend respondió 500');
      },
    });
    const res = await forgot(ana.email, failing);
    expect(res.status).toBe(204);
    expect(logs.join('\n')).toContain('auth.mail.send_failed');
    for (const secret of [ana.email, link.split('#token=')[1]!]) {
      expect(logs.join('\n')).not.toContain(secret);
    }
  });

  it.each([ana.email, 'nadie@example.test'])(
    'corta al 6º pedido por hora para %s, desde cualquier IP',
    async (email) => {
      vi.stubEnv('VERCEL', '1');
      const proxied = testApp({ mailer: mail.mailer });
      await teacher();
      let ip = 0;
      const send = () => forgot(email, proxied).set('X-Forwarded-For', `198.51.100.${++ip}`);
      for (let i = 0; i < 5; i++) expect((await send()).status).toBe(204);
      const sent = mail.sent.length;
      const limited = await send();
      expect(limited.status).toBe(429);
      expect(limited.body.error.code).toBe('RATE_LIMITED');
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(59 * 60);
      expect(mail.sent).toHaveLength(sent);
      const { rows } = await getDb().execute<{ key: string }>(
        sql`select key from rate_limits where key like 'auth:mail-reset:%'`,
      );
      expect(rows.map(({ key }) => key)).toEqual([
        expect.stringMatching(/^auth:mail-reset:[0-9a-f]{64}$/),
      ]);
    },
  );

  it('corta al pedido 21 por IP, aunque cambie el email', async () => {
    for (let i = 0; i < 20; i++) {
      expect((await forgot(`n${i}@example.test`)).status).toBe(204);
    }
    expect((await forgot('otra@example.test')).status).toBe(429);
  });
});

describe('cambiar la contraseña', () => {
  it('cambia la clave, cierra todas las sesiones y conserva la cuenta', async () => {
    const account = await teacher();
    const other = cookieOf(await signIn(ana.password));
    await forgot();

    const res = await reset(mail.tokenFor());
    expect(res.status).toBe(204);
    expect(res.headers['set-cookie']).toBeUndefined();
    for (const cookie of [account.cookie, other]) {
      expect((await refresh(app, cookie)).status).toBe(401);
    }
    expect((await signIn(ana.password)).status).toBe(401);
    const signedIn = await signIn(NEW_PASSWORD);
    expect(signedIn.status).toBe(200);
    expect(signedIn.body.data.user.id).toBe(account.id);
    expect(await stored()).toEqual([]);
  });

  it('el link sirve una sola vez', async () => {
    await teacher();
    await forgot();
    const token = mail.tokenFor();
    expect((await reset(token)).status).toBe(204);
    const again = await reset(token, 'otra-clave-inventada');
    expect(again.status).toBe(400);
    expect(again.body).toEqual(INVALID_TOKEN);
    expect((await signIn(NEW_PASSWORD)).status).toBe(200);
  });

  it('dos pedidos simultáneos: gana uno solo', async () => {
    await teacher();
    await forgot();
    const token = mail.tokenFor();
    const passwords = ['primera-clave-1', 'segunda-clave-2', 'tercera-clave-3'];
    const results = await Promise.all(passwords.map((password) => reset(token, password)));
    expect(results.map((res) => res.status).sort()).toEqual([204, 400, 400]);
    const winner = passwords[results.findIndex((res) => res.status === 204)]!;
    expect((await signIn(winner)).status).toBe(200);
  });

  it('a los 30 minutos ya venció y no cambia nada', async () => {
    await teacher();
    await forgot();
    advance(HALF_HOUR);
    const res = await reset(mail.tokenFor());
    expect(res.status).toBe(400);
    expect(res.body).toEqual(INVALID_TOKEN);
    expect((await signIn(ana.password)).status).toBe(200);
  });

  it('sirve un segundo antes de los 30 minutos', async () => {
    await teacher();
    await forgot();
    advance(HALF_HOUR - 1000);
    expect((await reset(mail.tokenFor())).status).toBe(204);
  });

  it('un link nuevo anula al anterior', async () => {
    await teacher();
    await forgot();
    const old = mail.tokenFor();
    await forgot();
    expect((await reset(old)).body).toEqual(INVALID_TOKEN);
    expect((await reset(mail.tokenFor())).status).toBe(204);
  });

  it('solo cambia la cuenta del link, diga lo que diga el pedido', async () => {
    await teacher();
    await teacher({ ...ana, email: 'berta@example.test' });
    await forgot();
    const res = await post(app, 'reset-password', {
      token: mail.tokenFor(),
      password: NEW_PASSWORD,
      email: 'berta@example.test',
    });
    expect(res.status).toBe(204);
    expect((await signIn(ana.password, 'berta@example.test')).status).toBe(200);
    expect((await signIn(NEW_PASSWORD, 'berta@example.test')).status).toBe(401);
  });

  it('un token de verificación o inventado no sirve', async () => {
    await register(app);
    for (const token of [mail.tokenFor(), 'a'.repeat(43)]) {
      expect((await reset(token)).body).toEqual(INVALID_TOKEN);
    }
    expect((await signIn(ana.password)).status).toBe(200);
  });

  it('una contraseña inválida no gasta el link', async () => {
    await teacher();
    await forgot();
    const res = await reset(mail.tokenFor(), 'corta');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect((await reset(mail.tokenFor())).status).toBe(204);
  });

  it('libera el tope de ingresos fallidos de ese email', async () => {
    vi.stubEnv('VERCEL', '1');
    app = testApp({ mailer: mail.mailer });
    await teacher();
    let ip = 0;
    const attempt = (password: string) =>
      signIn(password).set('X-Forwarded-For', `198.51.100.${++ip}`);
    for (let i = 0; i < 30; i++) expect((await attempt('no-es-la-clave')).status).toBe(401);
    expect((await attempt(ana.password)).status).toBe(429);
    await forgot();
    expect((await reset(mail.tokenFor())).status).toBe(204);
    expect((await attempt(NEW_PASSWORD)).status).toBe(200);
  });

  it('verifica la cuenta, y lo que tuviera quien la registró deja de servir', async () => {
    // Otra persona se registra primero con el email de la profesora.
    const intruder = await register(app);
    const stolen = intruder.body.data.accessToken as string;
    const verificationToken = mail.tokenFor();
    await forgot();

    expect((await reset(mail.tokenFor())).status).toBe(204);

    expect((await refresh(app, cookieOf(intruder))).status).toBe(401);
    expect((await getMe(app, stolen)).status).toBe(401);
    expect(
      (await request(app).get('/api/v1/courses').set('Authorization', `Bearer ${stolen}`)).status,
    ).toBe(401);
    const late = await post(app, 'verify-email', {
      token: verificationToken,
      password: ana.password,
    });
    expect(late.body.error.code).toBe('INVALID_TOKEN');
    expect((await signIn(ana.password)).status).toBe(401);
    const owner = await signIn(NEW_PASSWORD);
    expect(owner.body.data.user.emailVerified).toBe(true);
  });

  it('corta al pedido 21 por IP', async () => {
    for (let i = 0; i < 20; i++) expect((await reset('nada')).status).toBe(400);
    expect((await reset('nada')).status).toBe(429);
  });
});

describe('el aviso de contraseña cambiada', () => {
  const SUBJECT = 'Tu contraseña cambió en Gestora de Alumnos';

  it('llega a la casilla de la cuenta, sin token ni nombre, con qué hacer si no fue ella', async () => {
    await teacher();
    await forgot();
    const token = mail.tokenFor();
    mail.sent.length = 0;

    expect((await reset(token)).status).toBe(204);
    expect(mail.sent).toHaveLength(1);
    const message = mail.sent[0]!;
    expect(message.to).toBe(ana.email);
    expect(message.subject).toBe(SUBJECT);
    expect(message.link).toBe('http://localhost:5174/forgot-password');
    expect(message.text).toContain('Si no fuiste vos');
    expect(message.text).toContain('contraseña de tu correo');
    expect(message.text).toContain(message.link);
    for (const body of [message.text, message.html]) {
      for (const secret of ['#token=', token, ana.name, NEW_PASSWORD]) {
        expect(body).not.toContain(secret);
      }
    }
  });

  it('si el cambio no se hace, no avisa', async () => {
    await teacher();
    await forgot();
    const token = mail.tokenFor();
    mail.sent.length = 0;
    expect((await reset('a'.repeat(43))).status).toBe(400);
    expect((await reset(token, 'corta')).status).toBe(400);
    advance(HALF_HOUR);
    expect((await reset(token)).status).toBe(400);
    expect(mail.sent).toEqual([]);
  });

  it('si el aviso no sale, la contraseña igual cambió y el log no lleva el email', async () => {
    await teacher();
    await forgot();
    const logs: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args) => void logs.push(args.join(' ')));
    const failing = testApp({
      mailer: async () => {
        throw new MailerError('Resend respondió 500');
      },
    });
    const res = await post(failing, 'reset-password', {
      token: mail.tokenFor(),
      password: NEW_PASSWORD,
    });
    expect(res.status).toBe(204);
    expect((await signIn(NEW_PASSWORD)).status).toBe(200);
    expect(logs.join('\n')).toContain('auth.mail.send_failed');
    expect(logs.join('\n')).not.toContain(ana.email);
  });
});

describe('lo que tarda pedir el link', () => {
  const FLOOR = 400;
  const took = async (target: ReturnType<typeof testApp>, email: string) => {
    const started = performance.now();
    expect((await forgot(email, target)).status).toBe(204);
    return performance.now() - started;
  };

  it('es lo mismo exista o no la cuenta, aunque el mail sea lento', async () => {
    await teacher();
    let delivered = 0;
    const slow = testApp({
      forgotResponseMs: FLOOR,
      mailer: async () => {
        await new Promise((done) => setTimeout(done, 250));
        delivered += 1;
      },
    });
    const known = await took(slow, ana.email);
    // El mail salió antes de responder: en serverless, después puede no correr nada.
    expect(delivered).toBe(1);
    const unknown = await took(slow, 'nadie@example.test');
    for (const elapsed of [known, unknown]) expect(elapsed).toBeGreaterThanOrEqual(FLOOR - 5);
    expect(Math.abs(known - unknown)).toBeLessThan(150);
  });

  it('sin configurar nada espera más que lo que se le da al envío', { timeout: 15_000 }, async () => {
    expect(FORGOT_RESPONSE_MS).toBeGreaterThan(MAIL_TIMEOUT_MS);
    const real = testApp({ forgotResponseMs: undefined });
    expect(await took(real, 'nadie@example.test')).toBeGreaterThanOrEqual(FORGOT_RESPONSE_MS - 5);
  });
});

describe('una sesión que se abre a la par del cambio', () => {
  it('no sobrevive', async () => {
    const account = await teacher();
    await getDb().delete(refreshTokens);
    await forgot();
    let pending: Promise<{ status: number }> | undefined;
    // Como un ingreso a medio hacer: la cuenta tomada y su sesión todavía sin confirmar.
    await getDb().transaction(async (tx) => {
      await tx.execute(sql`select id from users where id = ${account.id} for no key update`);
      await tx.insert(refreshTokens).values({
        userId: account.id,
        tokenHash: 'a'.repeat(64),
        expiresAt: new Date(Date.now() + HALF_HOUR),
      });
      pending = reset(mail.tokenFor()).then((res) => res);
      await waitForBlocked();
    });
    expect((await pending!).status).toBe(204);
    expect(await getDb().select().from(refreshTokens)).toEqual([]);
  });
});

describe('un ingreso con la clave vieja a la par del cambio', () => {
  it('no deja una sesión abierta', async () => {
    const account = await teacher();
    await getDb().delete(refreshTokens);
    let pending: Promise<{ status: number }> | undefined;
    // Con la cuenta tomada, el ingreso lee la clave vieja y queda esperando para abrir la sesión.
    await getDb().transaction(async (tx) => {
      await tx.execute(sql`select id from users where id = ${account.id} for update`);
      pending = signIn(ana.password).then((res) => res);
      await vi.waitFor(async () => {
        const { rows } = await getDb().execute(
          sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
        );
        expect(rows.length).toBeGreaterThan(0);
      });
      await tx.update(users).set({ passwordHash: 'otra' }).where(eq(users.id, account.id));
    });
    expect((await pending!).status).toBe(401);
    expect(await getDb().select().from(refreshTokens)).toEqual([]);
  });
});
