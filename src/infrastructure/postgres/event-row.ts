import { ShipmentEvent } from '../../domain/shipment-event';
import { ShipmentStatus } from '../../domain/shipment-status';

export interface EventRow {
  tenant_id: string;
  tracking_number: string;
  event_id: string;
  status: ShipmentStatus;
  occurred_at: Date;
  note: string | null;
}

export const toEvent = (row: EventRow): ShipmentEvent => ({
  tenantId: row.tenant_id,
  trackingNumber: row.tracking_number,
  eventId: row.event_id,
  status: row.status,
  occurredAt: row.occurred_at,
  note: row.note,
});
