import { createRequire } from 'node:module';
import { TEST_DATABASE_URL } from '../server/src/test/database-url';

type PgClient = {
  connect(): Promise<void>;
  query(sql: string): Promise<unknown>;
  end(): Promise<void>;
};

// `pg` es dependencia del server, no de la raíz.
const { Client } = createRequire(new URL('../server/package.json', import.meta.url))('pg') as {
  Client: new (config: { connectionString: string }) => PgClient;
};

/**
 * Las pruebas gastan más registros que el tope por IP (20 cada 15 minutos): se vacían los contadores
 * al empezar y tras cada cuenta creada, solo en una base de pruebas. El limitador queda igual.
 */
export default async function clearRateLimits(): Promise<void> {
  const database = new URL(TEST_DATABASE_URL).pathname.slice(1);
  if (!database.startsWith('gestor_test')) {
    throw new Error(`El E2E solo corre contra una base de pruebas, no contra "${database}".`);
  }
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query('delete from rate_limits');
  } finally {
    await client.end();
  }
}
