import { WebhookRepository } from '../../application/ports/repositories';
import { Connection } from './connection';

export class PostgresWebhookRepository implements WebhookRepository {
  constructor(private readonly db: Connection) {}

  async save(tenantId: string, url: string): Promise<void> {
    await this.db.query(
      `INSERT INTO webhooks (tenant_id, url) VALUES ($1, $2)
       ON CONFLICT (tenant_id) DO UPDATE SET url = EXCLUDED.url, updated_at = now()`,
      [tenantId, url],
    );
  }
}
