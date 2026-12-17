import { Delivery, NotificationQueue } from '../../application/ports/repositories';
import { Connection } from './connection';
import { EventRow, toEvent } from './event-row';

type DeliveryRow = EventRow & { id: string; attempts: number; url: string };

/** Deadlines rely on PostgreSQL's now(): a single clock for every replica. */
export class PostgresNotificationQueue implements NotificationQueue {
  constructor(private readonly db: Connection) {}

  /**
   * SKIP LOCKED shares the work between workers without making them wait.
   * The JOIN leaves tenants without a webhook on hold, using no attempts.
   */
  async lease(limit: number, leaseMs: number, maxAttempts: number): Promise<Delivery[]> {
    const { rows } = await this.db.query<DeliveryRow>(
      `WITH due AS (
         SELECT n.id, w.url
         FROM notifications n
         JOIN webhooks w ON w.tenant_id = n.tenant_id
         WHERE n.status = 'PENDING' AND n.next_attempt_at <= now() AND n.attempts < $3
         ORDER BY n.next_attempt_at
         LIMIT $1
         FOR UPDATE OF n SKIP LOCKED
       )
       UPDATE notifications n
       SET attempts = n.attempts + 1,
           next_attempt_at = now() + $2 * interval '1 millisecond',
           updated_at = now()
       FROM due, shipment_events e
       WHERE n.id = due.id AND e.tenant_id = n.tenant_id AND e.event_id = n.event_id
       RETURNING n.id, n.attempts, due.url, e.tenant_id, e.tracking_number, e.event_id,
                 e.status, e.occurred_at, e.note`,
      [limit, leaseMs, maxAttempts],
    );
    return rows.map((row) => ({
      notificationId: row.id,
      attempt: row.attempts,
      url: row.url,
      event: toEvent(row),
    }));
  }

  async failExhausted(maxAttempts: number): Promise<number> {
    const { rowCount } = await this.db.query(
      `UPDATE notifications
       SET status = 'FAILED', next_attempt_at = NULL, last_error = 'NO_RESULT', updated_at = now()
       WHERE status = 'PENDING' AND attempts >= $1 AND next_attempt_at <= now()`,
      [maxAttempts],
    );
    return rowCount ?? 0;
  }

  async markSent({ notificationId, attempt }: Delivery): Promise<void> {
    await this.db.query(
      `UPDATE notifications
       SET status = 'SENT', next_attempt_at = NULL, last_error = NULL, updated_at = now()
       WHERE id = $1 AND attempts = $2 AND status = 'PENDING'`,
      [notificationId, attempt],
    );
  }

  async reschedule(
    { notificationId, attempt }: Delivery,
    delayMs: number,
    error: string,
  ): Promise<void> {
    await this.db.query(
      `UPDATE notifications
       SET next_attempt_at = now() + $3 * interval '1 millisecond', last_error = $4,
           updated_at = now()
       WHERE id = $1 AND attempts = $2 AND status = 'PENDING'`,
      [notificationId, attempt, delayMs, error],
    );
  }

  async markFailed({ notificationId, attempt }: Delivery, error: string): Promise<void> {
    await this.db.query(
      `UPDATE notifications
       SET status = 'FAILED', next_attempt_at = NULL, last_error = $3, updated_at = now()
       WHERE id = $1 AND attempts = $2 AND status = 'PENDING'`,
      [notificationId, attempt, error],
    );
  }
}
