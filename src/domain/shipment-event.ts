import { DomainError } from './errors';
import { ShipmentStatus } from './shipment-status';

export interface ShipmentEvent {
  tenantId: string;
  trackingNumber: string;
  eventId: string;
  status: ShipmentStatus;
  occurredAt: Date;
  note: string | null;
}

/** Allows for clock drift between systems. */
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

/** A date far in the future would freeze the current status of the shipment. */
export function assertValidOccurrence(occurredAt: Date, now: Date): void {
  if (Number.isNaN(occurredAt.getTime())) {
    throw new DomainError('INVALID_DATA', 'The event date is not valid');
  }
  if (occurredAt.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) {
    throw new DomainError('INVALID_DATA', 'The event date cannot be in the future');
  }
}

/** Tells a legitimate resend apart from an eventId reused with different data. */
export function isSameEvent(a: ShipmentEvent, b: ShipmentEvent): boolean {
  return (
    a.tenantId === b.tenantId &&
    a.trackingNumber === b.trackingNumber &&
    a.eventId.toLowerCase() === b.eventId.toLowerCase() &&
    a.status === b.status &&
    a.occurredAt.getTime() === b.occurredAt.getTime() &&
    a.note === b.note
  );
}
