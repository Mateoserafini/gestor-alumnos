import { z } from 'zod';

/** Valores de desarrollo local, no secretos: el proyecto anda sin ningún .env. */
const LOCAL_DEFAULTS = {
  DATABASE_URL: 'postgres://gestora:gestora@localhost:5434/gestor_dev',
  CORS_ALLOWED_ORIGINS: 'http://localhost:5174',
  APP_URL: 'http://localhost:5174',
  JWT_ACCESS_SECRET: 'local-dev-access-secret-not-a-secret-0123456789',
  JWT_REFRESH_SECRET: 'local-dev-refresh-secret-not-a-secret-0123456789',
};

const originsSchema = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  )
  .pipe(z.array(z.url()).min(1));

/** Solo un origen: de acá salen los links de los mails. */
const appUrlSchema = z.string().transform((value, ctx) => {
  const url = URL.parse(value);
  if (url && /^https?:$/.test(url.protocol) && url.href === `${url.origin}/`) return url.origin;
  ctx.addIssue({ code: 'custom' });
  return z.NEVER;
});

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.url(),
  CORS_ALLOWED_ORIGINS: originsSchema,
  APP_URL: appUrlSchema,
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  // Sin ellas la app anda igual: solo falta lo que depende de cada una.
  RESEND_API_KEY: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
});

/** En producción los links llevan un token: nunca por http. */
const productionSchema = envSchema.refine((env) => env.APP_URL.startsWith('https:'), {
  path: ['APP_URL'],
});

export type Env = z.infer<typeof envSchema>;

/** En Vercel es producción aunque falte NODE_ENV. */
export const isProduction = (source: Record<string, string | undefined> = process.env): boolean =>
  source.NODE_ENV === 'production' || Boolean(source.VERCEL);

export function parseEnv(source: Record<string, string | undefined>): Env {
  // Una variable vacía cuenta como ausente.
  const defined = Object.fromEntries(Object.entries(source).filter(([, value]) => value));
  const result = isProduction(defined)
    ? productionSchema.safeParse(defined)
    : envSchema.safeParse({ ...LOCAL_DEFAULTS, ...defined });
  if (!result.success) {
    // Solo los nombres: los valores pueden ser secretos.
    const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid environment variables: ${fields}`);
  }
  return result.data;
}

let cached: Env | undefined;

export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
