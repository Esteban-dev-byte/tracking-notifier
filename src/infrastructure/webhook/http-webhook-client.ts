import { DeliveryResult, WebhookClient, WebhookSecrets } from '../../application/ports/services';
import { ShipmentEvent } from '../../domain/shipment-event';
import { sign } from './signature';

const TIMEOUT_MS = 5000;

export class HttpWebhookClient implements WebhookClient {
  constructor(
    private readonly secrets: WebhookSecrets,
    private readonly timeoutMs = TIMEOUT_MS,
  ) {}

  async send(url: string, event: ShipmentEvent, attempt: number): Promise<DeliveryResult> {
    const body = serialize(event);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: this.buildHeaders(event, attempt, body),
        body,
        // A redirect could lead to the internal network: it counts as a failure.
        redirect: 'manual',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      // Only the status matters: the body is discarded to free the connection.
      await response.body?.cancel();
      return response.ok ? { ok: true } : { ok: false, error: `HTTP ${response.status}` };
    } catch (error) {
      return { ok: false, error: describeFailure(error) };
    }
  }

  private buildHeaders(
    event: ShipmentEvent,
    attempt: number,
    body: string,
  ): Record<string, string> {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    return {
      'Content-Type': 'application/json',
      'X-Event-Id': event.eventId,
      'X-Attempt': String(attempt),
      'X-Timestamp': timestamp,
      'X-Signature': sign(this.secrets.secretFor(event.tenantId), timestamp, body),
    };
  }
}

/** Uses the same field names the event was received with. */
const serialize = (event: ShipmentEvent): string =>
  JSON.stringify({
    eventId: event.eventId,
    trackingNumber: event.trackingNumber,
    estado: event.status,
    fechaEvento: event.occurredAt.toISOString(),
    observacion: event.note,
  });

/** A short code, without the URL or any other client data. */
function describeFailure(error: unknown): string {
  const { name, cause } = error as { name?: string; cause?: { code?: string } };
  if (name === 'TimeoutError') return 'TIMEOUT';
  return `CONNECTION ${cause?.code ?? 'UNKNOWN'}`;
}
