export interface AppConfig {
  port: number;
  databaseUrl: string;
  /** Master key from which the signing secret of each tenant is derived. */
  signingKey: string;
  allowPrivateWebhooks: boolean;
  retryBaseDelayMs: number;
  pollIntervalMs: number;
  logLevel: string;
}

const MIN_KEY_LENGTH = 32;

/** Fails at startup if the configuration is invalid. Never shows the values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const signingKey = required(env, 'WEBHOOK_SIGNING_KEY');
  if (signingKey.length < MIN_KEY_LENGTH) {
    throw new Error(`WEBHOOK_SIGNING_KEY must have at least ${MIN_KEY_LENGTH} characters`);
  }
  return {
    port: positiveInteger(env, 'PORT', 3000),
    databaseUrl: required(env, 'DATABASE_URL'),
    signingKey,
    allowPrivateWebhooks: env.ALLOW_PRIVATE_WEBHOOKS === 'true',
    retryBaseDelayMs: positiveInteger(env, 'RETRY_BASE_DELAY_MS', 5000),
    pollIntervalMs: positiveInteger(env, 'POLL_INTERVAL_MS', 500),
    logLevel: env.LOG_LEVEL || 'info',
  };
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function positiveInteger(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const value = env[name] ? Number(env[name]) : fallback;
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}
