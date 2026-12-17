import { Histogram } from '@opentelemetry/api';
import { DeliveryResult, WebhookClient } from '../../application/ports/services';
import { ShipmentEvent } from '../../domain/shipment-event';

/** Decorator: measures any WebhookClient without changing it or its callers. */
export class MeteredWebhookClient implements WebhookClient {
  constructor(
    private readonly client: WebhookClient,
    private readonly duration: Histogram,
  ) {}

  async send(url: string, event: ShipmentEvent, attempt: number): Promise<DeliveryResult> {
    const startedAt = performance.now();
    const result = await this.client.send(url, event, attempt);
    const seconds = (performance.now() - startedAt) / 1000;
    this.duration.record(seconds, { outcome: result.ok ? 'success' : 'failure' });
    return result;
  }
}
