import { Pool } from 'pg';
import { TransactionalRepositories, UnitOfWork } from '../../application/ports/unit-of-work';
import { PostgresEventRepository } from './postgres-event.repository';
import { PostgresNotificationOutbox } from './postgres-notification-outbox';
import { PostgresShipmentRepository } from './postgres-shipment.repository';

export class PostgresUnitOfWork implements UnitOfWork {
  constructor(private readonly pool: Pool) {}

  async run<T>(work: (repositories: TransactionalRepositories) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    let connectionError: Error | undefined;
    try {
      await client.query('BEGIN');
      const result = await work({
        shipments: new PostgresShipmentRepository(client),
        events: new PostgresEventRepository(client),
        outbox: new PostgresNotificationOutbox(client),
      });
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch((e: Error) => (connectionError = e));
      throw error;
    } finally {
      // If even the ROLLBACK failed, the connection is discarded instead of reused.
      client.release(connectionError);
    }
  }
}
