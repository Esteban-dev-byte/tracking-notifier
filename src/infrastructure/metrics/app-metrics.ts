import { IncomingMessage, ServerResponse } from 'node:http';
import { Histogram } from '@opentelemetry/api';
import { PrometheusExporter } from '@opentelemetry/exporter-prometheus';
import { MeterProvider } from '@opentelemetry/sdk-metrics';

export type CountByStatus = () => Promise<Record<string, number>>;

/** OpenTelemetry instruments, exposed in Prometheus format. */
export class AppMetrics {
  /** Its count by outcome also tells how many deliveries succeeded or failed. */
  readonly deliveryDuration: Histogram;
  private readonly exporter = new PrometheusExporter({ preventServerStart: true });

  /** Tenants are not used as labels: each one would create new time series. */
  constructor(countUnsentNotifications: CountByStatus) {
    const meter = new MeterProvider({ readers: [this.exporter] }).getMeter('tracking-notifier');

    this.deliveryDuration = meter.createHistogram('webhook_delivery_duration_seconds', {
      description: 'Duration of each webhook delivery attempt, by outcome',
      advice: { explicitBucketBoundaries: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5] },
    });

    meter
      .createObservableGauge('notifications_unsent', {
        description: 'Notifications that are pending or failed for good, by status',
      })
      .addCallback(async (gauge) => {
        for (const [status, total] of Object.entries(await countUnsentNotifications())) {
          gauge.observe(total, { status });
        }
      });
  }

  writeTo(request: IncomingMessage, response: ServerResponse): void {
    this.exporter.getMetricsRequestHandler(request, response);
  }
}
