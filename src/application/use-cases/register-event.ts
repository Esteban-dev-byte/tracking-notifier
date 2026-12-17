import { DomainError } from '../../domain/errors';
import { ShipmentEvent, assertValidOccurrence, isSameEvent } from '../../domain/shipment-event';
import { Clock } from '../ports/services';
import { UnitOfWork } from '../ports/unit-of-work';

export interface RegisterEventResult {
  duplicate: boolean;
}

export class RegisterEvent {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * Stores the event, the new status and the pending notification in a single
   * transaction (outbox): either all of them are saved or none is.
   */
  async execute(event: ShipmentEvent): Promise<RegisterEventResult> {
    assertValidOccurrence(event.occurredAt, this.clock.now());

    return this.unitOfWork.run(async ({ shipments, events, outbox }) => {
      const shipment = await shipments.getLocked(event.tenantId, event.trackingNumber);

      // Checked before the transition: resending the event that closed the
      // shipment is a duplicate, not an invalid transition.
      const existing = await events.findById(event.tenantId, event.eventId);
      if (existing) return this.resolveRepeated(existing, event);

      shipment.changeStatus(event.status, event.occurredAt);

      // The lock is per shipment: another one may have just taken this eventId.
      if (!(await events.insert(event))) throw eventIdReused();

      await shipments.save(shipment);
      await outbox.enqueue(event);
      return { duplicate: false };
    });
  }

  private resolveRepeated(existing: ShipmentEvent, received: ShipmentEvent): RegisterEventResult {
    if (!isSameEvent(existing, received)) throw eventIdReused();
    return { duplicate: true };
  }
}

const eventIdReused = () =>
  new DomainError('EVENT_ID_REUSED', 'The eventId was already used with different data');
