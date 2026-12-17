import { ShipmentEvent } from '../../domain/shipment-event';

export interface Clock {
  now(): Date;
}

export type DeliveryResult = { ok: true } | { ok: false; error: string };

export interface WebhookClient {
  /** Never throws: every failure is returned as a result. */
  send(url: string, event: ShipmentEvent, attempt: number): Promise<DeliveryResult>;
}

export interface WebhookSecrets {
  /** Secret used to sign the notifications of a tenant. */
  secretFor(tenantId: string): string;
}

export interface Logger {
  info(data: Record<string, unknown>, message: string): void;
  error(data: Record<string, unknown>, message: string): void;
}
