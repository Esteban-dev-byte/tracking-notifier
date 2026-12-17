import 'reflect-metadata';
import { createHmac, randomUUID } from 'node:crypto';
import { IncomingHttpHeaders, Server, ServerResponse, createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createApp } from '../../src/create-app';
import { ShipmentEvent } from '../../src/domain/shipment-event';
import { HttpWebhookClient } from '../../src/infrastructure/webhook/http-webhook-client';
import { TestDatabase, startTestDatabase } from './test-database';

jest.setTimeout(120_000);

interface ReceivedRequest {
  body: string;
  headers: IncomingHttpHeaders;
}

let db: TestDatabase;
let app: NestExpressApplication;
let clientServer: Server;
let clientUrl: string;
let received: ReceivedRequest[];
let respond: (response: ServerResponse, requestNumber: number) => void;

beforeAll(async () => {
  db = await startTestDatabase();
  clientServer = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    received.push({ body, headers: req.headers });
    respond(res, received.length);
  });
  await new Promise<void>((ready) => clientServer.listen(0, '127.0.0.1', ready));
  clientUrl = `http://127.0.0.1:${(clientServer.address() as AddressInfo).port}/hook`;

  app = await createApp({
    port: 0,
    databaseUrl: db.url,
    signingKey: 'fictitious-key-used-only-in-tests-1234',
    allowPrivateWebhooks: true,
    retryBaseDelayMs: 2, // 2, 8, 32 and 128 ms
    pollIntervalMs: 10,
    logLevel: 'silent',
  });
  await app.init();
});
afterAll(async () => {
  clientServer?.closeAllConnections();
  clientServer?.close();
  await app?.close();
  await db?.stop();
});
beforeEach(async () => {
  received = [];
  respond = (res) => res.writeHead(200).end();
  await db.clear();
});

const configureWebhook = async (): Promise<string> => {
  const { body } = await request(app.getHttpServer())
    .put('/v1/webhook')
    .set('X-Tenant-Id', 'acme')
    .send({ url: clientUrl })
    .expect(200);
  return body.secret;
};

const postEvent = (eventId: string = randomUUID()) =>
  request(app.getHttpServer())
    .post('/v1/shipments/G1/events')
    .set('X-Tenant-Id', 'acme')
    .send({ eventId, estado: 'EN_RUTA', fechaEvento: '2026-01-01T10:00:00Z' });

const listNotifications = async (status: string) => {
  const { body } = await request(app.getHttpServer())
    .get(`/v1/notifications?status=${status}`)
    .set('X-Tenant-Id', 'acme')
    .expect(200);
  return body;
};

async function waitForNotification(status: string) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const [notification] = await listNotifications(status);
    if (notification) return notification;
    await sleep(20);
  }
  throw new Error(`No notification reached the ${status} status`);
}

describe('notifying the client', () => {
  it('delivers the event with a signature the client can verify', async () => {
    const secret = await configureWebhook();
    const eventId = randomUUID();
    await postEvent(eventId).expect(201);
    await waitForNotification('SENT');

    const [{ body, headers }] = received;
    expect(JSON.parse(body)).toEqual({
      eventId,
      trackingNumber: 'G1',
      estado: 'EN_RUTA',
      fechaEvento: '2026-01-01T10:00:00.000Z',
      observacion: null,
    });
    const expected = createHmac('sha256', secret)
      .update(`${headers['x-timestamp']}.${body}`)
      .digest('hex');
    expect(headers['x-signature']).toBe(`sha256=${expected}`);
  });

  it('does not notify a repeated event again', async () => {
    await configureWebhook();
    const eventId = randomUUID();
    await postEvent(eventId).expect(201);
    await waitForNotification('SENT');

    await postEvent(eventId).expect(200);
    await sleep(200);
    expect(received).toHaveLength(1);
  });

  it('retries after a failure until it is delivered', async () => {
    respond = (res, requestNumber) => res.writeHead(requestNumber < 3 ? 500 : 200).end();
    await configureWebhook();
    await postEvent().expect(201);

    expect(await waitForNotification('SENT')).toMatchObject({ attempts: 3, lastError: null });
    expect(received.map((r) => r.headers['x-attempt'])).toEqual(['1', '2', '3']);
  });

  it('is marked as failed after five failures and can be looked up', async () => {
    respond = (res) => res.writeHead(503).end();
    await configureWebhook();
    await postEvent().expect(201);

    expect(await waitForNotification('FAILED')).toMatchObject({
      attempts: 5,
      lastError: 'HTTP 503',
      nextAttemptAt: null,
    });
    await sleep(300);
    expect(received).toHaveLength(5);
  });

  it('keeps accepting events while the webhook hangs', async () => {
    const hanging: ServerResponse[] = [];
    respond = (res) => hanging.push(res);
    await configureWebhook();

    await postEvent().expect(201);
    while (hanging.length === 0) await sleep(10);
    // The first delivery is still open at this point.
    await postEvent().expect(201);
    expect(await listNotifications('PENDING')).toHaveLength(2);

    respond = (res) => res.writeHead(200).end();
    hanging.forEach((res) => res.writeHead(200).end());
    await waitForNotification('SENT');
  });
});

it('exposes delivery and failure metrics', async () => {
  respond = (res) => res.writeHead(500).end();
  await configureWebhook();
  await postEvent().expect(201);
  await waitForNotification('FAILED');

  const { text } = await request(app.getHttpServer()).get('/metrics').expect(200);

  expect(text).toMatch(/notifications_unsent\{[^}]*status="FAILED"[^}]*\} 1\b/);
  expect(text).toMatch(/notifications_unsent\{[^}]*status="PENDING"[^}]*\} 0\b/);
  expect(text).toMatch(/webhook_delivery_duration_seconds_count\{[^}]*outcome="failure"/);
  expect(text).not.toContain('acme');
});

describe('HttpWebhookClient', () => {
  const client = new HttpWebhookClient({ secretFor: () => 'secret' }, 100);
  const event: ShipmentEvent = {
    tenantId: 'acme',
    trackingNumber: 'G1',
    eventId: 'e1',
    status: 'CREADA',
    occurredAt: new Date(),
    note: null,
  };

  it('gives up on a delivery that exceeds the time limit', async () => {
    respond = () => {};
    expect(await client.send(clientUrl, event, 1)).toEqual({ ok: false, error: 'TIMEOUT' });
  });

  it('does not follow redirects', async () => {
    respond = (res) => res.writeHead(302, { Location: clientUrl }).end();
    expect(await client.send(clientUrl, event, 1)).toEqual({ ok: false, error: 'HTTP 302' });
    expect(received).toHaveLength(1);
  });

  it('reports a refused connection', async () => {
    expect(await client.send('http://127.0.0.1:9999/', event, 1)).toEqual({
      ok: false,
      error: 'CONNECTION ECONNREFUSED',
    });
  });
});
