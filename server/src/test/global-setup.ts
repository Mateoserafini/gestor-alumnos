import { runMigrations } from '../db/migrate';
import { TEST_DATABASE_URL } from './database-url';

export default async function setup(): Promise<void> {
  await runMigrations(TEST_DATABASE_URL);
}
