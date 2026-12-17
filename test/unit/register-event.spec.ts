import { TransactionalRepositories } from '../../src/application/ports/unit-of-work';
import { RegisterEvent } from '../../src/application/use-cases/register-event';
import { Shipment } from '../../src/domain/shipment';
import { ShipmentEvent } from '../../src/domain/shipment-event';

const now = new Date('2026-01-01T12:00:00Z');
const event: ShipmentEvent = {
  tenantId: 'acme',
  trackingNumber: 'G1',
  eventId: 'e1',
  status: 'ENTREGADA',
  occurredAt: now,
  note: null,
};

interface Scenario {
  shipment?: Shipment;
  existing?: ShipmentEvent;
  inserted?: boolean;
}

function setUp({ shipment, existing, inserted = true }: Scenario = {}) {
  const repositories = {
    shipments: {
      getLocked: jest.fn().mockResolvedValue(shipment ?? new Shipment('acme', 'G1')),
      find: jest.fn(),
      save: jest.fn(),
    },
    events: {
      findById: jest.fn().mockResolvedValue(existing ?? null),
      insert: jest.fn().mockResolvedValue(inserted),
      listByShipment: jest.fn(),
    },
    outbox: { enqueue: jest.fn() },
  } satisfies TransactionalRepositories;
  const useCase = new RegisterEvent({ run: (work) => work(repositories) }, { now: () => now });
  return { useCase, ...repositories };
}

describe('RegisterEvent', () => {
  it('stores the event, the status and the notification', async () => {
    const { useCase, shipments, events, outbox } = setUp();

    await expect(useCase.execute(event)).resolves.toEqual({ duplicate: false });

    expect(events.insert).toHaveBeenCalledWith(event);
    expect(shipments.save.mock.calls[0][0].current.status).toBe('ENTREGADA');
    expect(outbox.enqueue).toHaveBeenCalledTimes(1);
  });

  it('treats a resend of the event that closed the shipment as a duplicate', async () => {
    const shipment = new Shipment('acme', 'G1', { status: 'ENTREGADA', since: now });
    const { useCase, events, outbox } = setUp({ shipment, existing: event });

    await expect(useCase.execute({ ...event })).resolves.toEqual({ duplicate: true });

    expect(events.insert).not.toHaveBeenCalled();
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it('rejects an eventId reused with different data', async () => {
    const { useCase } = setUp({ existing: { ...event, status: 'EN_RUTA' } });
    await expect(useCase.execute(event)).rejects.toMatchObject({ code: 'EVENT_ID_REUSED' });
  });

  it('rejects the eventId if another shipment took it at the same time', async () => {
    const { useCase, outbox } = setUp({ inserted: false });
    await expect(useCase.execute(event)).rejects.toMatchObject({ code: 'EVENT_ID_REUSED' });
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });
});
