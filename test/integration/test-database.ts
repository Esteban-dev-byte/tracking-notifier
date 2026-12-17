import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { Pool } from 'pg';
import { migrate } from '../../src/infrastructure/postgres/migrate';

export interface TestDatabase {
  pool: Pool;
  url: string;
  clear(): Promise<void>;
  stop(): Promise<void>;
}

/** Starts a real, disposable PostgreSQL with the schema applied. */
export async function startTestDatabase(): Promise<TestDatabase> {
  const container = await new PostgreSqlContainer('postgres:17-alpine').start();
  const url = container.getConnectionUri();
  const pool = new Pool({ connectionString: url, max: 20 });
  await migrate(pool);

  return {
    pool,
    url,
    clear: async () => {
      await pool.query('TRUNCATE shipments, shipment_events, webhooks, notifications CASCADE');
    },
    stop: async () => {
      await pool.end();
      await container.stop();
    },
  };
}
