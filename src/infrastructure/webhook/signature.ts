import { createHmac } from 'node:crypto';
import { WebhookSecrets } from '../../application/ports/services';

const hmac = (key: string, text: string) => createHmac('sha256', key).update(text).digest('hex');

/** Derives a different secret per tenant, so none is stored in the database. */
export class DerivedWebhookSecrets implements WebhookSecrets {
  constructor(private readonly masterKey: string) {}

  secretFor(tenantId: string): string {
    return hmac(this.masterKey, `webhook:${tenantId}`);
  }
}

/** The timestamp is signed too, so that clients can reject old replays. */
export const sign = (secret: string, timestamp: string, body: string): string =>
  `sha256=${hmac(secret, `${timestamp}.${body}`)}`;
