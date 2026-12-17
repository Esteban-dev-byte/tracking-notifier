import { parseWebhookUrl } from '../../domain/webhook-url';
import { WebhookRepository } from '../ports/repositories';
import { WebhookSecrets } from '../ports/services';

export interface ConfiguredWebhook {
  url: string;
  secret: string;
}

export class ConfigureWebhook {
  constructor(
    private readonly webhooks: WebhookRepository,
    private readonly secrets: WebhookSecrets,
    private readonly allowPrivateHosts: boolean,
  ) {}

  async execute(tenantId: string, requestedUrl: string): Promise<ConfiguredWebhook> {
    const url = parseWebhookUrl(requestedUrl, this.allowPrivateHosts);
    await this.webhooks.save(tenantId, url);
    return { url, secret: this.secrets.secretFor(tenantId) };
  }
}
