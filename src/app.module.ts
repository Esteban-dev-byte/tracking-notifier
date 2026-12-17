import { DynamicModule, Module, OnApplicationShutdown } from '@nestjs/common';
import { LoggerModule, PinoLogger } from 'nestjs-pino';
import { Pool } from 'pg';
import { ConfigureWebhook } from './application/use-cases/configure-webhook';
import { DispatchNotifications } from './application/use-cases/dispatch-notifications';
import { GetShipmentHistory } from './application/use-cases/get-shipment-history';
import { ListNotifications } from './application/use-cases/list-notifications';
import { RegisterEvent } from './application/use-cases/register-event';
import { AppConfig } from './infrastructure/config/app-config';
import { loggingOptions } from './infrastructure/config/logging';
import { HealthController } from './infrastructure/http/health.controller';
import { MetricsController } from './infrastructure/http/metrics.controller';
import { NotificationsController } from './infrastructure/http/notifications.controller';
import { ShipmentsController } from './infrastructure/http/shipments.controller';
import { AppMetrics } from './infrastructure/metrics/app-metrics';
import { MeteredWebhookClient } from './infrastructure/metrics/metered-webhook-client';
import { countUnsentNotifications } from './infrastructure/postgres/count-unsent-notifications';
import { PostgresEventRepository } from './infrastructure/postgres/postgres-event.repository';
import { PostgresNotificationQueue } from './infrastructure/postgres/postgres-notification-queue';
import { PostgresNotificationReader } from './infrastructure/postgres/postgres-notification-reader';
import { PostgresShipmentRepository } from './infrastructure/postgres/postgres-shipment.repository';
import { PostgresUnitOfWork } from './infrastructure/postgres/postgres-unit-of-work';
import { PostgresWebhookRepository } from './infrastructure/postgres/postgres-webhook.repository';
import { HttpWebhookClient } from './infrastructure/webhook/http-webhook-client';
import { DerivedWebhookSecrets } from './infrastructure/webhook/signature';
import { NotificationWorker } from './infrastructure/worker/notification-worker';

/** Composition root: the only place that connects ports to their adapters. */
@Module({})
export class AppModule implements OnApplicationShutdown {
  constructor(private readonly pool: Pool) {}

  static create(config: AppConfig, pool: Pool): DynamicModule {
    const secrets = new DerivedWebhookSecrets(config.signingKey);
    const metrics = new AppMetrics(() => countUnsentNotifications(pool));

    return {
      module: AppModule,
      imports: [LoggerModule.forRoot(loggingOptions(config.logLevel))],
      controllers: [
        ShipmentsController,
        NotificationsController,
        HealthController,
        MetricsController,
      ],
      providers: [
        { provide: Pool, useValue: pool },
        { provide: AppMetrics, useValue: metrics },
        {
          provide: RegisterEvent,
          useValue: new RegisterEvent(new PostgresUnitOfWork(pool), { now: () => new Date() }),
        },
        {
          provide: GetShipmentHistory,
          useValue: new GetShipmentHistory(
            new PostgresShipmentRepository(pool),
            new PostgresEventRepository(pool),
          ),
        },
        {
          provide: ConfigureWebhook,
          useValue: new ConfigureWebhook(
            new PostgresWebhookRepository(pool),
            secrets,
            config.allowPrivateWebhooks,
          ),
        },
        {
          provide: ListNotifications,
          useValue: new ListNotifications(new PostgresNotificationReader(pool)),
        },
        {
          provide: NotificationWorker,
          inject: [PinoLogger],
          useFactory: (logger: PinoLogger) =>
            new NotificationWorker(
              new DispatchNotifications(
                new PostgresNotificationQueue(pool),
                new MeteredWebhookClient(new HttpWebhookClient(secrets), metrics.deliveryDuration),
                logger,
                config.retryBaseDelayMs,
              ),
              logger,
              config.pollIntervalMs,
            ),
        },
      ],
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
