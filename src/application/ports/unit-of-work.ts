import { EventRepository, NotificationOutbox, ShipmentRepository } from './repositories';

export interface TransactionalRepositories {
  shipments: ShipmentRepository;
  events: EventRepository;
  outbox: NotificationOutbox;
}

export interface UnitOfWork {
  /** Commits everything if the function resolves; rolls everything back if it throws. */
  run<T>(work: (repositories: TransactionalRepositories) => Promise<T>): Promise<T>;
}
