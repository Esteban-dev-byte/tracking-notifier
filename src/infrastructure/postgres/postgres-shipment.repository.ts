import { ShipmentRepository } from '../../application/ports/repositories';
import { Shipment } from '../../domain/shipment';
import { ShipmentStatus } from '../../domain/shipment-status';
import { Connection } from './connection';

interface ShipmentRow {
  status: ShipmentStatus | null;
  status_since: Date | null;
}

export class PostgresShipmentRepository implements ShipmentRepository {
  constructor(private readonly db: Connection) {}

  async getLocked(tenantId: string, trackingNumber: string): Promise<Shipment> {
    await this.db.query(
      `INSERT INTO shipments (tenant_id, tracking_number) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [tenantId, trackingNumber],
    );
    const { rows } = await this.db.query<ShipmentRow>(
      `SELECT status, status_since FROM shipments
       WHERE tenant_id = $1 AND tracking_number = $2 FOR UPDATE`,
      [tenantId, trackingNumber],
    );
    return toShipment(tenantId, trackingNumber, rows[0]);
  }

  async find(tenantId: string, trackingNumber: string): Promise<Shipment | null> {
    const { rows } = await this.db.query<ShipmentRow>(
      `SELECT status, status_since FROM shipments
       WHERE tenant_id = $1 AND tracking_number = $2`,
      [tenantId, trackingNumber],
    );
    return rows[0] ? toShipment(tenantId, trackingNumber, rows[0]) : null;
  }

  async save(shipment: Shipment): Promise<void> {
    await this.db.query(
      `UPDATE shipments SET status = $3, status_since = $4
       WHERE tenant_id = $1 AND tracking_number = $2`,
      [
        shipment.tenantId,
        shipment.trackingNumber,
        shipment.current?.status,
        shipment.current?.since,
      ],
    );
  }
}

function toShipment(tenantId: string, trackingNumber: string, row: ShipmentRow): Shipment {
  const current =
    row.status && row.status_since ? { status: row.status, since: row.status_since } : null;
  return new Shipment(tenantId, trackingNumber, current);
}
