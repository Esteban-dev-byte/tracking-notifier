import { DomainError } from '../../domain/errors';
import { ShipmentEvent } from '../../domain/shipment-event';
import { ShipmentStatus } from '../../domain/shipment-status';
import { EventRepository, ShipmentRepository } from '../ports/repositories';

export interface ShipmentHistory {
  trackingNumber: string;
  currentStatus: ShipmentStatus;
  events: ShipmentEvent[];
}

export class GetShipmentHistory {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly events: EventRepository,
  ) {}

  async execute(tenantId: string, trackingNumber: string): Promise<ShipmentHistory> {
    const shipment = await this.shipments.find(tenantId, trackingNumber);
    // Same error when it belongs to another tenant: its existence is not revealed.
    if (!shipment?.current) {
      throw new DomainError('SHIPMENT_NOT_FOUND', 'The shipment does not exist');
    }
    return {
      trackingNumber,
      currentStatus: shipment.current.status,
      events: await this.events.listByShipment(tenantId, trackingNumber),
    };
  }
}
