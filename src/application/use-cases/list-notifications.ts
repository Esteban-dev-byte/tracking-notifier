import { Notification } from '../../domain/notification';
import { NotificationFilter, NotificationReader } from '../ports/repositories';

export class ListNotifications {
  constructor(private readonly notifications: NotificationReader) {}

  execute(tenantId: string, filter: NotificationFilter): Promise<Notification[]> {
    return this.notifications.list(tenantId, filter);
  }
}
