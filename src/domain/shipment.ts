import { DomainError } from './errors';
import { ShipmentStatus, isFinalStatus } from './shipment-status';

export interface CurrentStatus {
  status: ShipmentStatus;
  since: Date;
}

export class Shipment {
  constructor(
    readonly tenantId: string,
    readonly trackingNumber: string,
    /** Null only while its first event is being registered. */
    private _current: CurrentStatus | null = null,
  ) {}

  get current(): CurrentStatus | null {
    return this._current;
  }

  changeStatus(status: ShipmentStatus, occurredAt: Date): void {
    if (this._current && isFinalStatus(this._current.status)) {
      throw new DomainError(
        'INVALID_TRANSITION',
        `The shipment is already ${this._current.status} and cannot change`,
      );
    }
    // A late event is kept in the history but does not move the status backwards.
    // A final status always applies: the shipment ended even if we learn it late.
    const isLate = this._current !== null && occurredAt < this._current.since;
    if (!isLate || isFinalStatus(status)) {
      this._current = { status, since: occurredAt };
    }
  }
}
