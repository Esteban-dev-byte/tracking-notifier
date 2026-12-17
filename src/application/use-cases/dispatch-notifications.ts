import { MAX_ATTEMPTS, nextRetryDelayMs } from '../../domain/retry-policy';
import { Delivery, NotificationQueue } from '../ports/repositories';
import { Logger, WebhookClient } from '../ports/services';

const BATCH_SIZE = 20;
/** Must comfortably exceed the time limit of a delivery (5 s). */
const LEASE_MS = 30_000;

export class DispatchNotifications {
  constructor(
    private readonly queue: NotificationQueue,
    private readonly client: WebhookClient,
    private readonly logger: Logger,
    private readonly retryBaseDelayMs: number,
  ) {}

  /** Processes one batch and returns how many deliveries were attempted. */
  async execute(): Promise<number> {
    const exhausted = await this.queue.failExhausted(MAX_ATTEMPTS);
    if (exhausted > 0) this.logger.error({ exhausted }, 'notifications failed without a result');

    const deliveries = await this.queue.lease(BATCH_SIZE, LEASE_MS, MAX_ATTEMPTS);
    // allSettled: failing to save one result must not affect the rest of the
    // batch. That notification is retried once its lease expires.
    const results = await Promise.allSettled(deliveries.map((d) => this.deliver(d)));
    for (const result of results) {
      if (result.status === 'rejected') {
        this.logger.error({ err: result.reason }, 'could not save the delivery result');
      }
    }
    return deliveries.length;
  }

  private async deliver(delivery: Delivery): Promise<void> {
    const { event, attempt, url } = delivery;
    const result = await this.client.send(url, event, attempt);
    const context = { tenantId: event.tenantId, eventId: event.eventId, attempt };

    if (result.ok) {
      await this.queue.markSent(delivery);
      this.logger.info(context, 'notification sent');
      return;
    }
    await this.handleFailure(delivery, result.error, context);
  }

  private async handleFailure(
    delivery: Delivery,
    reason: string,
    context: Record<string, unknown>,
  ): Promise<void> {
    const delayMs = nextRetryDelayMs(delivery.attempt, this.retryBaseDelayMs);
    if (delayMs === null) {
      await this.queue.markFailed(delivery, reason);
      this.logger.error({ ...context, reason }, 'notification failed');
      return;
    }
    await this.queue.reschedule(delivery, delayMs, reason);
    this.logger.info({ ...context, reason, delayMs }, 'notification rescheduled');
  }
}
