import { EventRepository } from '../../application/ports/repositories';
import { ShipmentEvent } from '../../domain/shipment-event';
import { Connection } from './connection';
import { EventRow, toEvent } from './event-row';

export class PostgresEventRepository implements EventRepository {
  constructor(private readonly db: Connection) {}

  async findById(tenantId: string, eventId: string): Promise<ShipmentEvent | null> {
    const { rows } = await this.db.query<EventRow>(
      `SELECT * FROM shipment_events WHERE tenant_id = $1 AND event_id = $2`,
      [tenantId, eventId],
    );
    return rows[0] ? toEvent(rows[0]) : null;
  }

  async insert(event: ShipmentEvent): Promise<boolean> {
    const { rowCount } = await this.db.query(
      `INSERT INTO shipment_events
         (tenant_id, event_id, tracking_number, status, occurred_at, note)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (tenant_id, event_id) DO NOTHING`,
      [
        event.tenantId,
        event.eventId,
        event.trackingNumber,
        event.status,
        event.occurredAt,
        event.note,
      ],
    );
    return rowCount === 1;
  }

  async listByShipment(tenantId: string, trackingNumber: string): Promise<ShipmentEvent[]> {
    const { rows } = await this.db.query<EventRow>(
      `SELECT * FROM shipment_events WHERE tenant_id = $1 AND tracking_number = $2
       ORDER BY occurred_at, sequence`,
      [tenantId, trackingNumber],
    );
    return rows.map(toEvent);
  }
}
