import { NotificationFilter, NotificationReader } from '../../application/ports/repositories';
import { Notification, NotificationStatus } from '../../domain/notification';
import { Connection } from './connection';

interface NotificationRow {
  id: string;
  event_id: string;
  tracking_number: string;
  status: NotificationStatus;
  attempts: number;
  next_attempt_at: Date | null;
  last_error: string | null;
  created_at: Date;
  updated_at: Date;
}

export class PostgresNotificationReader implements NotificationReader {
  constructor(private readonly db: Connection) {}

  async list(tenantId: string, filter: NotificationFilter): Promise<Notification[]> {
    const { rows } = await this.db.query<NotificationRow>(
      `SELECT n.*, e.tracking_number
       FROM notifications n
       JOIN shipment_events e ON e.tenant_id = n.tenant_id AND e.event_id = n.event_id
       WHERE n.tenant_id = $1 AND ($2::text IS NULL OR n.status = $2)
       ORDER BY n.created_at DESC, n.id
       LIMIT $3 OFFSET $4`,
      [tenantId, filter.status ?? null, filter.limit, filter.offset],
    );
    return rows.map(toNotification);
  }
}

const toNotification = (row: NotificationRow): Notification => ({
  id: row.id,
  eventId: row.event_id,
  trackingNumber: row.tracking_number,
  status: row.status,
  attempts: row.attempts,
  nextAttemptAt: row.next_attempt_at,
  lastError: row.last_error,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});
