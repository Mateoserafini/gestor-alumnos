import { DEMO_HOURS, loginInputSchema, verifyEmailInputSchema } from '@gestora/shared/auth';
import { sql } from 'drizzle-orm';
import type { Request, RequestHandler, Response } from 'express';
import {
  ipKeyGenerator,
  rateLimit,
  type Options,
  type RateLimitRequestHandler,
  type Store,
} from 'express-rate-limit';
import { getDb } from '../../config/db';
import { emailVerificationTokens } from '../../db/schema/index';
import { readRefreshCookie } from '../../modules/auth/auth.cookies';
import { findMailTokenAccount, findUserById } from '../../modules/auth/auth.repository';
import { purgeExpiredDemos } from '../../modules/auth/demo.purge';
import { hashToken, loginAttemptKey, verifyRefreshToken } from '../../modules/auth/tokens';
import { AppError } from '../errors/app-error';
import { getUserId } from './require-auth';

const WINDOW_MS = 15 * 60 * 1000;
const PURGE_BATCH = 100;

/**
 * Las claves llevan la IP, que no se guarda más allá de su ventana. Sin cron: quien abre una ventana
 * borra un lote de vencidas (más de las que agrega). `skip locked`: no espera a nadie. Si falla,
 * el pedido sigue: la borra la próxima ventana.
 */
async function purgeExpired(): Promise<void> {
  try {
    await getDb().execute(sql`
      delete from rate_limits where key = any(array(
        select key from rate_limits where reset_at <= now() limit ${PURGE_BATCH} for update skip locked
      ))
    `);
  } catch {
    console.error(JSON.stringify({ event: 'rate_limit.purge_failed' }));
  }
}

/** Store de express-rate-limit sobre Postgres: el contador sobrevive entre instancias serverless. */
class PostgresStore implements Store {
  readonly localKeys = false;

  constructor(
    readonly prefix: string,
    private windowMs = WINDOW_MS,
  ) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private key(key: string): string {
    return `${this.prefix}:${key}`;
  }

  increment(key: string) {
    return this.add(key, 1);
  }

  /** Un solo `insert … on conflict`: cuenta bien aunque lleguen pedidos a la vez. */
  async add(key: string, amount: number) {
    const resetAt = new Date(Date.now() + this.windowMs);
    const result = await getDb().execute<{ hits: number; reset_at: Date | string }>(sql`
      insert into rate_limits (key, hits, reset_at)
      values (${this.key(key)}, ${amount}, ${resetAt.toISOString()})
      on conflict (key) do update set
        hits = case when rate_limits.reset_at <= now() then excluded.hits else rate_limits.hits + excluded.hits end,
        reset_at = case when rate_limits.reset_at <= now() then excluded.reset_at else rate_limits.reset_at end
      returning hits, reset_at
    `);
    const row = result.rows[0]!;
    const totalHits = Number(row.hits);
    // Sin cron: abrir una ventana (una renovación de sesión, los pedidos de una cuenta) limpia.
    if (totalHits === amount) {
      await purgeExpired();
      await purgeExpiredDemos(new Date());
    }
    return { totalHits, resetTime: new Date(row.reset_at) };
  }

  async decrement(key: string): Promise<void> {
    await getDb().execute(
      sql`update rate_limits set hits = greatest(hits - 1, 0) where key = ${this.key(key)}`,
    );
  }

  async resetKey(key: string): Promise<void> {
    await getDb().execute(sql`delete from rate_limits where key = ${this.key(key)}`);
  }
}

/**
 * Pedidos privados por cuenta cada 15 minutos, entre lecturas y escrituras: cargar un curso de 30
 * alumnos y 8 núcleos son 240 notas.
 */
const ACCOUNT_LIMIT_MAX = 1500;

/** Fallos de login por email: el tope por IP no alcanza contra quien tiene muchas IPs. */
const LOGIN_FAILURES_MAX = 30;

const tooMany = () =>
  new AppError(429, 'RATE_LIMITED', 'Demasiados intentos. Probá de nuevo en unos minutos.');

function limiter(
  prefix: string,
  max: number,
  options: Partial<Options> = {},
  error: () => AppError = tooMany,
): RateLimitRequestHandler {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: new PostgresStore(prefix),
    ...options,
    // Sin proxy la cabecera se ignora a propósito (`trust proxy`): el aviso de la librería sobra.
    validate: { xForwardedForHeader: false },
    handler: (_req, _res, next) => {
      next(error());
    },
  });
}

/** Tope por IP en ventanas de 15 minutos; cada `name` lleva su propio contador. */
export const authRateLimit = (name: string, max: number) => limiter(`auth:${name}`, max);

const DEMO_MS = DEMO_HOURS * 60 * 60 * 1000;
const DEMO_PREFIX = 'auth:demo';

/**
 * Demos que se crean desde una IP en lo que dura una: junta a lo sumo 12 a la vez (dos ventanas
 * seguidas) de las 50 que entran, así que ocuparlas todas pide 5 IPs o más.
 */
const DEMOS_PER_IP = 6;

export const demoRateLimit = () =>
  limiter(DEMO_PREFIX, DEMOS_PER_IP, {
    windowMs: DEMO_MS,
    keyGenerator: (req) => ipKeyGenerator(req.ip!),
  });

/**
 * El pedido que no creó una demo (ocupado o lleno) no gasta el cupo. No se usa `skipFailedRequests`:
 * también lo devolvería a quien corta el pedido, y la demo se crea igual.
 */
export const refundDemoAttempt = (req: Request) =>
  new PostgresStore(DEMO_PREFIX).decrement(ipKeyGenerator(req.ip!));

/**
 * Una demo se crea sin probar nada, así que tiene tope de cambios y de lo que manda a guardar en
 * toda su vida. Alcanzan para dos cursos enteros de notas o 39 observaciones de 5000 letras, y con
 * las 50 demos el peor caso de todas queda bajo 60 MB (spec §5.6).
 */
const DEMO_WRITES_MAX = 600;
const DEMO_BYTES_MAX = 200_000;

const demoLimit = () =>
  new AppError(
    403,
    'DEMO_LIMIT',
    'La demo llegó a su máximo de cambios. Creá tu cuenta para seguir.',
  );

/** Las lecturas y las cuentas reales no cuentan; `requireVerified` marca la demo. */
const isDemoWrite = (req: Request, res: Response) => req.method !== 'GET' && Boolean(res.locals.demo);

/** Va después de `requireVerified`. */
export const demoWriteLimit = () =>
  limiter(
    'demo:writes',
    DEMO_WRITES_MAX,
    {
      windowMs: DEMO_MS,
      skip: (req, res) => !isDemoWrite(req, res),
      keyGenerator: (req) => getUserId(req),
    },
    demoLimit,
  );

const demoBytes = new PostgresStore('demo:bytes', DEMO_MS);

/** Va después de `requireVerified`. Cuenta los bytes del cuerpo: nada guarda más que eso. */
export const demoTextLimit: RequestHandler = async (req, res, next) => {
  if (isDemoWrite(req, res)) {
    const size = Buffer.byteLength(JSON.stringify(req.body ?? {}));
    const { totalHits } = await demoBytes.add(getUserId(req), size);
    if (totalHits > DEMO_BYTES_MAX) throw demoLimit();
  }
  next();
};

/**
 * La cuenta de una cookie de sesión firmada por el server y sin vencer, sin tocar la base. Refresh y
 * logout no comparten con quien usa la misma IP (un colegio) el tope de quien la trae.
 */
async function cookieAccount(req: Request): Promise<string | undefined> {
  const token = readRefreshCookie(req);
  return token ? verifyRefreshToken(token).catch(() => undefined) : undefined;
}

/** Con sesión cuenta por cuenta; sin ella, por IP. */
const byCookieAccount: Partial<Options> = {
  keyGenerator: async (req) => {
    const account = await cookieAccount(req);
    return account ? `account:${account}` : ipKeyGenerator(req.ip!);
  },
};

export const refreshRateLimit = (max: number) => limiter('auth:refresh', max, byCookieAccount);

/**
 * Salidas por cuenta cada 15 minutos. Holgado: salir tiene que andar, pero una cookie firmada y ya
 * revocada no puede repetirse sin fin.
 */
const LOGOUT_ACCOUNT_MAX = 200;

/** `max` es el tope por IP de quien no trae una sesión. */
export const logoutRateLimit = (max: number) =>
  limiter('auth:logout', max, {
    ...byCookieAccount,
    limit: async (req) => ((await cookieAccount(req)) ? LOGOUT_ACCOUNT_MAX : max),
  });

/** Mails por hora a una misma dirección o cuenta: nadie puede llenar una casilla. */
const MAILS_MAX = 5;
const MAIL_WINDOW_MS = 60 * 60 * 1000;
const LOGIN_EMAIL_PREFIX = 'auth:login-email';

/** Va después de `requireAuth`: cuenta por profesora, desde la IP que sea. */
export const accountRateLimit = () =>
  limiter('account', ACCOUNT_LIMIT_MAX, { keyGenerator: (req) => getUserId(req) });

/** El email como lo busca el login. */
const loginEmail = (req: Request) => loginInputSchema.shape.email.safeParse(req.body?.email);

/** Cuenta solo las entradas que fallan, exista o no la cuenta, desde la IP que sea. */
export const loginEmailRateLimit = () =>
  limiter(LOGIN_EMAIL_PREFIX, LOGIN_FAILURES_MAX, { skipSuccessfulRequests: true, ...byEmail });

/** Sin un email válido el pedido responde 400 sin probar ni mandar nada. */
const byEmail: Partial<Options> = {
  skip: (req) => !loginEmail(req).success,
  keyGenerator: (req) => loginAttemptKey(loginEmail(req).data!),
};

/** Al cambiar la contraseña por mail, los fallos anteriores dejan de contar. */
export const clearLoginFailures = (email: string) =>
  new PostgresStore(LOGIN_EMAIL_PREFIX).resetKey(loginAttemptKey(email));

/** `ana+algo@x` llega a la casilla de `ana@x`: para no llenarla, cuentan juntas. */
const inboxKey = (email: string) => loginAttemptKey(email.replace(/\+[^@]*@/, '@'));

/** Cuenta todos los pedidos a esa casilla, exista o no la cuenta: el 429 no revela nada. */
export const emailMailRateLimit = (name: string) =>
  limiter(`auth:mail-${name}`, MAILS_MAX, {
    windowMs: MAIL_WINDOW_MS,
    skip: byEmail.skip,
    keyGenerator: (req) => inboxKey(loginEmail(req).data!),
  });

/**
 * Para los pedidos que no traen el email: deja en `res.locals.email` el de la cuenta a la que
 * apuntan. Sin cuenta detrás no hay nada que contar.
 */
const withEmail =
  (find: (req: Request) => Promise<string | undefined>): RequestHandler =>
  async (req, res, next) => {
    res.locals.email = await find(req);
    next();
  };

const byAccountEmail = (key: (email: string) => string): Partial<Options> => ({
  skip: (_req, res) => !res.locals.email,
  keyGenerator: (_req, res) => key(res.locals.email as string),
});

/** Va después de `requireAuth`. */
export const accountMailRateLimit = () => [
  withEmail(async (req) => (await findUserById(getDb(), getUserId(req)))?.email),
  limiter('auth:mail-resend', MAILS_MAX, {
    windowMs: MAIL_WINDOW_MS,
    ...byAccountEmail(inboxKey),
  }),
];

/**
 * La contraseña que se prueba con un link de verificación cuenta en el mismo tope que los ingresos
 * fallidos de ese email: no es otra forma de adivinarla.
 */
export const linkPasswordRateLimit = (now: () => Date) => [
  withEmail(async (req) => {
    const input = verifyEmailInputSchema.safeParse(req.body);
    if (!input.success) return undefined;
    const tokenHash = hashToken(input.data.token);
    const account = await findMailTokenAccount(getDb(), emailVerificationTokens, tokenHash, now());
    return account?.email;
  }),
  limiter(LOGIN_EMAIL_PREFIX, LOGIN_FAILURES_MAX, {
    skipSuccessfulRequests: true,
    ...byAccountEmail(loginAttemptKey),
  }),
];
