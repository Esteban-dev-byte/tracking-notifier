import { randomUUID } from 'node:crypto';
import { RegisterEvent } from '../../src/application/use-cases/register-event';
import { ShipmentEvent } from '../../src/domain/shipment-event';
import { migrate } from '../../src/infrastructure/postgres/migrate';
import { PostgresEventRepository } from '../../src/infrastructure/postgres/postgres-event.repository';
import { PostgresNotificationQueue } from '../../src/infrastructure/postgres/postgres-notification-queue';
import { PostgresNotificationReader } from '../../src/infrastructure/postgres/postgres-notification-reader';
import { PostgresShipmentRepository } from '../../src/infrastructure/postgres/postgres-shipment.repository';
import { PostgresUnitOfWork } from '../../src/infrastructure/postgres/postgres-unit-of-work';
import { PostgresWebhookRepository } from '../../src/infrastructure/postgres/postgres-webhook.repository';
import { TestDatabase, startTestDatabase } from './test-database';

jest.setTimeout(120_000);

const LEASE_MS = 30_000;
const MAX_ATTEMPTS = 5;

let db: TestDatabase;
let registerEvent: RegisterEvent;
let queue: PostgresNotificationQueue;
let webhooks: PostgresWebhookRepository;

beforeAll(async () => {
  db = await startTestDatabase();
  registerEvent = new RegisterEvent(new PostgresUnitOfWork(db.pool), { now: () => new Date() });
  queue = new PostgresNotificationQueue(db.pool);
  webhooks = new PostgresWebhookRepository(db.pool);
});
afterAll(() => db?.stop());
beforeEach(() => db.clear());

const buildEvent = (changes: Partial<ShipmentEvent> = {}): ShipmentEvent => ({
  tenantId: 'acme',
  trackingNumber: 'G1',
  eventId: randomUUID(),
  status: 'EN_RUTA',
  occurredAt: new Date('2026-01-01T10:00:00Z'),
  note: null,
  ...changes,
});

const countRows = async (table: 'shipments' | 'shipment_events' | 'notifications') =>
  (await db.pool.query(`SELECT count(*)::int AS total FROM ${table}`)).rows[0].total;

const lease = () => queue.lease(10, LEASE_MS, MAX_ATTEMPTS);

const expireLeases = () =>
  db.pool.query(`UPDATE notifications SET next_attempt_at = now() - interval '1 second'`);

describe('registering events', () => {
  it('stores and notifies once when the same event arrives in parallel', async () => {
    const event = buildEvent();

    const results = await Promise.all(
      Array.from({ length: 10 }, () => registerEvent.execute(event)),
    );

    expect(results.filter((r) => !r.duplicate)).toHaveLength(1);
    expect(await countRows('shipment_events')).toBe(1);
    expect(await countRows('notifications')).toBe(1);
  });

  it('lets only one of two competing final statuses win', async () => {
    const results = await Promise.allSettled([
      registerEvent.execute(buildEvent({ status: 'ENTREGADA' })),
      registerEvent.execute(buildEvent({ status: 'DEVUELTA' })),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await countRows('shipment_events')).toBe(1);
  });

  it('accepts an eventId in only one of two shipments at the same time', async () => {
    const eventId = randomUUID();
    const results = await Promise.allSettled([
      registerEvent.execute(buildEvent({ eventId, trackingNumber: 'G1' })),
      registerEvent.execute(buildEvent({ eventId, trackingNumber: 'G2' })),
    ]);

    expect(results.filter((r) => r.status === 'rejected')).toEqual([
      expect.objectContaining({ reason: expect.objectContaining({ code: 'EVENT_ID_REUSED' }) }),
    ]);
    // The rollback leaves no empty shipment behind.
    expect(await countRows('shipments')).toBe(1);
  });

  it('keeps tenants apart even with the same tracking number and eventId', async () => {
    const event = buildEvent();
    await registerEvent.execute(event);
    await registerEvent.execute({ ...event, tenantId: 'globex', status: 'ENTREGADA' });

    const shipments = new PostgresShipmentRepository(db.pool);
    const events = new PostgresEventRepository(db.pool);
    expect((await shipments.find('acme', 'G1'))?.current?.status).toBe('EN_RUTA');
    expect((await shipments.find('globex', 'G1'))?.current?.status).toBe('ENTREGADA');
    expect(await events.listByShipment('acme', 'G1')).toHaveLength(1);
  });
});

describe('leasing notifications', () => {
  it('never gives the same notification to two workers', async () => {
    await webhooks.save('acme', 'https://client.example');
    for (let i = 0; i < 10; i++) await registerEvent.execute(buildEvent());

    const batches = await Promise.all([lease(), lease()]);

    const ids = batches.flat().map((delivery) => delivery.notificationId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('hands the notification of a dead worker to another one', async () => {
    await webhooks.save('acme', 'https://client.example');
    await registerEvent.execute(buildEvent());

    const [first] = await lease();
    expect(await lease()).toEqual([]);

    await expireLeases();
    const [second] = await lease();
    expect(second).toMatchObject({ notificationId: first.notificationId, attempt: 2 });

    // The first worker comes back: its result no longer counts.
    await queue.markFailed(first, 'TIMEOUT');
    const reader = new PostgresNotificationReader(db.pool);
    const [notification] = await reader.list('acme', { limit: 10, offset: 0 });
    expect(notification.status).toBe('PENDING');
  });

  it('fails without a sixth attempt if the worker died during the fifth', async () => {
    await webhooks.save('acme', 'https://client.example');
    await registerEvent.execute(buildEvent());
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await expireLeases();
      await lease();
    }
    // The lease is still valid: the fifth attempt could end well.
    expect(await queue.failExhausted(MAX_ATTEMPTS)).toBe(0);

    await expireLeases();
    expect(await lease()).toEqual([]);
    expect(await queue.failExhausted(MAX_ATTEMPTS)).toBe(1);
  });

  it('waits without using attempts until the tenant has a webhook', async () => {
    await registerEvent.execute(buildEvent());
    expect(await lease()).toEqual([]);

    await webhooks.save('acme', 'https://client.example');
    expect(await lease()).toEqual([expect.objectContaining({ attempt: 1 })]);
  });
});

it('can run the migrations more than once', async () => {
  await expect(Promise.all([migrate(db.pool), migrate(db.pool)])).resolves.toBeDefined();
});
