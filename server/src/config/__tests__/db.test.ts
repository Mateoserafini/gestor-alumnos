import { describe, expect, it } from 'vitest';
import { poolConfig } from '../db';

describe('conexión', () => {
  it('directa: corta la consulta lenta también en el server', () => {
    const config = poolConfig('postgres://u:p@ep-algo.sa-east-1.aws.neon.tech/app?sslmode=require');
    expect(config).toMatchObject({ statement_timeout: 5000, query_timeout: 5000, max: 5 });
  });

  it('por el pooler de Neon: no manda parámetros de arranque que PgBouncer rechaza', () => {
    const url = 'postgres://u:p@ep-algo-123-pooler.sa-east-1.aws.neon.tech/app?sslmode=require';
    const config = poolConfig(url);
    expect(config).not.toHaveProperty('statement_timeout');
    expect(config).toMatchObject({
      connectionString: url,
      query_timeout: 5000,
      connectionTimeoutMillis: 3000,
      max: 5,
    });
  });
});
