import { setTimeout as sleep } from 'node:timers/promises';
import { BeforeApplicationShutdown, OnApplicationBootstrap } from '@nestjs/common';
import { Logger } from '../../application/ports/services';
import { DispatchNotifications } from '../../application/use-cases/dispatch-notifications';

/** Dispatches notifications continuously while the application is alive. */
export class NotificationWorker implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly stopping = new AbortController();
  private loop: Promise<void> = Promise.resolve();

  constructor(
    private readonly dispatchNotifications: DispatchNotifications,
    private readonly logger: Logger,
    private readonly pollIntervalMs: number,
  ) {}

  onApplicationBootstrap(): void {
    this.loop = this.runLoop();
  }

  /** Waits for the current batch to finish before the database is closed. */
  async beforeApplicationShutdown(): Promise<void> {
    this.stopping.abort();
    await this.loop;
  }

  private async runLoop(): Promise<void> {
    const { signal } = this.stopping;
    while (!signal.aborted) {
      const processed = await this.processBatch();
      // After some work there may be more: it only rests when the queue is empty.
      if (processed === 0) {
        await sleep(this.pollIntervalMs, undefined, { signal }).catch(() => {});
      }
    }
  }

  private async processBatch(): Promise<number> {
    try {
      return await this.dispatchNotifications.execute();
    } catch (err) {
      this.logger.error({ err }, 'could not dispatch notifications');
      return 0;
    }
  }
}
