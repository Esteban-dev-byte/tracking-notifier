import { Notification, NotificationStatus } from '../../domain/notification';
import { Shipment } from '../../domain/shipment';
import { ShipmentEvent } from '../../domain/shipment-event';

export interface ShipmentRepository {
  /** Locks the shipment until the transaction ends, creating it if needed. */
  getLocked(tenantId: string, trackingNumber: string): Promise<Shipment>;
  find(tenantId: string, trackingNumber: string): Promise<Shipment | null>;
  save(shipment: Shipment): Promise<void>;
}

export interface EventRepository {
  findById(tenantId: string, eventId: string): Promise<ShipmentEvent | null>;
  /** Returns false if the tenant already had an event with that eventId. */
  insert(event: ShipmentEvent): Promise<boolean>;
  /** In chronological order, by the date the event occurred. */
  listByShipment(tenantId: string, trackingNumber: string): Promise<ShipmentEvent[]>;
}

export interface WebhookRepository {
  save(tenantId: string, url: string): Promise<void>;
}

/** What registering an event needs: leave its notification ready to be sent. */
export interface NotificationOutbox {
  enqueue(event: ShipmentEvent): Promise<void>;
}

/** A notification leased to a worker, with everything needed to send it. */
export interface Delivery {
  notificationId: string;
  /** Number of this attempt, starting at 1. */
  attempt: number;
  url: string;
  event: ShipmentEvent;
}

/** What the worker needs. */
export interface NotificationQueue {
  /**
   * Leases due notifications and counts the attempt. Nobody else can take them
   * for `leaseMs`; if the worker dies, they become available again afterwards.
   */
  lease(limit: number, leaseMs: number, maxAttempts: number): Promise<Delivery[]>;
  /** Fails those whose last attempt never reported a result (dead worker). */
  failExhausted(maxAttempts: number): Promise<number>;

  // These only take effect while `delivery` is still the current attempt.
  markSent(delivery: Delivery): Promise<void>;
  reschedule(delivery: Delivery, delayMs: number, error: string): Promise<void>;
  markFailed(delivery: Delivery, error: string): Promise<void>;
}

export interface NotificationFilter {
  status?: NotificationStatus;
  limit: number;
  offset: number;
}

/** What tenants need to look up their notifications. */
export interface NotificationReader {
  list(tenantId: string, filter: NotificationFilter): Promise<Notification[]>;
}
