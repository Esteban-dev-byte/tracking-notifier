import { NotificationOutbox } from '../../application/ports/repositories';
import { ShipmentEvent } from '../../domain/shipment-event';
import { Connection } from './connection';

export class PostgresNotificationOutbox implements NotificationOutbox {
  constructor(private readonly db: Connection) {}

  async enqueue(event: ShipmentEvent): Promise<void> {
    await this.db.query(`INSERT INTO notifications (tenant_id, event_id) VALUES ($1, $2)`, [
      event.tenantId,
      event.eventId,
    ]);
  }
}
