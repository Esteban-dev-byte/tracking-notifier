import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createApp } from '../../src/create-app';
import { TestDatabase, startTestDatabase } from './test-database';

jest.setTimeout(120_000);

let db: TestDatabase;
let app: NestExpressApplication;

beforeAll(async () => {
  db = await startTestDatabase();
  app = await createApp({
    port: 0,
    databaseUrl: db.url,
    signingKey: 'fictitious-key-used-only-in-tests-1234',
    allowPrivateWebhooks: false,
    retryBaseDelayMs: 10,
    pollIntervalMs: 20,
    logLevel: 'silent',
  });
  await app.init();
});
afterAll(async () => {
  await app?.close();
  await db?.stop();
});
beforeEach(() => db.clear());

const buildBody = (changes: object = {}) => ({
  eventId: randomUUID(),
  estado: 'CREADA',
  fechaEvento: '2026-01-01T10:00:00Z',
  ...changes,
});

const postEvent = (body: object, tenant = 'acme') =>
  request(app.getHttpServer())
    .post('/v1/shipments/G1/events')
    .set('X-Tenant-Id', tenant)
    .send(body);

const get = (path: string, tenant = 'acme') =>
  request(app.getHttpServer()).get(path).set('X-Tenant-Id', tenant);

describe('POST /v1/shipments/:trackingNumber/events', () => {
  it('answers 201 to a new event and 200 to a repeated one', async () => {
    const body = buildBody();
    await postEvent(body).expect(201, { eventId: body.eventId, duplicate: false });
    await postEvent(body).expect(200, { eventId: body.eventId, duplicate: true });
  });

  it('answers 409 if the shipment is already closed', async () => {
    await postEvent(buildBody({ estado: 'ENTREGADA' })).expect(201);
    const { body } = await postEvent(buildBody({ estado: 'EN_RUTA' })).expect(409);
    expect(body.error.code).toBe('INVALID_TRANSITION');
  });

  it.each([
    ['eventId', { eventId: '123' }],
    ['status', { estado: 'PERDIDA' }],
    ['date without time zone', { fechaEvento: '2026-01-01T10:00:00' }],
    ['date that does not exist', { fechaEvento: '2026-02-30T10:00:00Z' }],
    ['impossible time zone', { fechaEvento: '2026-01-01T10:00:00+99:99' }],
    ['future date', { fechaEvento: '2999-01-01T10:00:00Z' }],
    ['null character in the note', { observacion: 'a\0b' }],
    ['unknown field', { other: 1 }],
  ])('answers 400 with the common error format: %s', async (_, change) => {
    const response = await postEvent(buildBody(change)).expect(400);
    expect(response.body).toEqual({
      error: {
        code: 'INVALID_DATA',
        message: expect.any(String),
        details: expect.any(Array),
        requestId: response.headers['x-request-id'],
      },
    });
  });

  it('uses the same format for malformed, empty or huge bodies and unknown routes', async () => {
    const http = request(app.getHttpServer());
    const post = () => http.post('/v1/shipments/G1/events').set('X-Tenant-Id', 'acme');

    const cases = [
      { response: await post().type('json').send('{broken'), status: 400, code: 'INVALID_DATA' },
      { response: await post(), status: 400, code: 'INVALID_DATA' },
      {
        response: await post().send({ observacion: 'x'.repeat(20_000) }),
        status: 413,
        code: 'BODY_TOO_LARGE',
      },
      { response: await http.get('/nothing'), status: 404, code: 'ROUTE_NOT_FOUND' },
    ];
    for (const { response, status, code } of cases) {
      expect(response.status).toBe(status);
      expect(response.body.error.code).toBe(code);
    }
  });

  it('requires a valid X-Tenant-Id', async () => {
    await request(app.getHttpServer())
      .post('/v1/shipments/G1/events')
      .send(buildBody())
      .expect(400);
    await postEvent(buildBody(), 'a b').expect(400);
  });
});

describe('GET /v1/shipments/:trackingNumber', () => {
  it('returns the current status and the events in chronological order', async () => {
    await postEvent(buildBody({ estado: 'EN_RUTA', fechaEvento: '2026-01-01T12:00:00Z' }));
    await postEvent(buildBody({ estado: 'CREADA', fechaEvento: '2026-01-01T08:00:00Z' }));

    const { body } = await get('/v1/shipments/G1').expect(200);

    expect(body.currentStatus).toBe('EN_RUTA');
    expect(body.events.map((e: { estado: string }) => e.estado)).toEqual(['CREADA', 'EN_RUTA']);
  });

  it('does not tell a shipment of another tenant apart from an unknown one', async () => {
    await postEvent(buildBody());
    const foreign = await get('/v1/shipments/G1', 'globex').expect(404);
    const unknown = await get('/v1/shipments/G9', 'globex').expect(404);
    expect(foreign.body.error.message).toBe(unknown.body.error.message);
  });
});

describe('webhook and notifications', () => {
  it('rejects a URL in a private network', async () => {
    await request(app.getHttpServer())
      .put('/v1/webhook')
      .set('X-Tenant-Id', 'acme')
      .send({ url: 'http://169.254.169.254/' })
      .expect(400);
  });

  it('does not show the notifications of another tenant', async () => {
    await postEvent(buildBody());
    expect((await get('/v1/notifications').expect(200)).body).toHaveLength(1);
    expect((await get('/v1/notifications', 'globex').expect(200)).body).toEqual([]);
  });

  it('limits the page size', async () => {
    await get('/v1/notifications?limit=1000').expect(400);
  });
});

it('exposes health and OpenAPI', async () => {
  await request(app.getHttpServer()).get('/health').expect(200, { status: 'ok' });
  const { body } = await request(app.getHttpServer()).get('/docs-json').expect(200);
  expect(Object.keys(body.paths)).toContain('/v1/shipments/{trackingNumber}/events');
});
