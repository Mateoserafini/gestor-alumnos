import { z } from 'zod';

/** Valores de desarrollo local, no secretos: el proyecto anda sin ningún .env. */
const LOCAL_DEFAULTS = {
  DATABASE_URL: 'postgres://gestora:gestora@localhost:5434/gestor_dev',
  CORS_ALLOWED_ORIGINS: 'http://localhost:5174',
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

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.url(),
  CORS_ALLOWED_ORIGINS: originsSchema,
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  // Una variable vacía cuenta como ausente.
  const defined = Object.fromEntries(Object.entries(source).filter(([, value]) => value));
  // En Vercel nunca se usan los valores locales, aunque falte NODE_ENV.
  const production = defined.NODE_ENV === 'production' || Boolean(defined.VERCEL);
  const result = envSchema.safeParse(production ? defined : { ...LOCAL_DEFAULTS, ...defined });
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
