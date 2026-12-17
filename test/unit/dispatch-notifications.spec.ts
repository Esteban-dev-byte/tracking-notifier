import { Delivery, NotificationQueue } from '../../src/application/ports/repositories';
import { DeliveryResult } from '../../src/application/ports/services';
import { DispatchNotifications } from '../../src/application/use-cases/dispatch-notifications';

const delivery = (attempt: number, notificationId = 'n1'): Delivery => ({
  notificationId,
  attempt,
  url: 'https://client.example',
  event: {
    tenantId: 'acme',
    trackingNumber: 'G1',
    eventId: 'e1',
    status: 'CREADA',
    occurredAt: new Date(),
    note: 'private note',
  },
});

function setUp(deliveries: Delivery[], result: DeliveryResult) {
  const queue = {
    failExhausted: jest.fn().mockResolvedValue(0),
    lease: jest.fn().mockResolvedValue(deliveries),
    markSent: jest.fn(),
    reschedule: jest.fn(),
    markFailed: jest.fn(),
  } satisfies NotificationQueue;
  const client = { send: jest.fn().mockResolvedValue(result) };
  const logger = { info: jest.fn(), error: jest.fn() };
  return { useCase: new DispatchNotifications(queue, client, logger, 1000), queue, logger };
}

describe('DispatchNotifications', () => {
  it('marks as sent what the client accepts', async () => {
    const { useCase, queue } = setUp([delivery(1)], { ok: true });
    await useCase.execute();
    expect(queue.markSent).toHaveBeenCalledTimes(1);
  });

  it('reschedules a failure while there are attempts left', async () => {
    const fourth = delivery(4);
    const { useCase, queue } = setUp([fourth], { ok: false, error: 'HTTP 500' });
    await useCase.execute();
    expect(queue.reschedule).toHaveBeenCalledWith(fourth, expect.any(Number), 'HTTP 500');
    expect(queue.markFailed).not.toHaveBeenCalled();
  });

  it('marks as failed on the fifth failure', async () => {
    const fifth = delivery(5);
    const { useCase, queue } = setUp([fifth], { ok: false, error: 'TIMEOUT' });
    await useCase.execute();
    expect(queue.markFailed).toHaveBeenCalledWith(fifth, 'TIMEOUT');
    expect(queue.reschedule).not.toHaveBeenCalled();
  });

  it('keeps going when the result of one delivery cannot be saved', async () => {
    const { useCase, queue } = setUp([delivery(1, 'n1'), delivery(1, 'n2')], { ok: true });
    queue.markSent.mockRejectedValueOnce(new Error('connection lost'));
    await expect(useCase.execute()).resolves.toBe(2);
    expect(queue.markSent).toHaveBeenCalledTimes(2);
  });

  it('does not log the note of the event', async () => {
    const { useCase, logger } = setUp([delivery(5)], { ok: false, error: 'TIMEOUT' });
    await useCase.execute();
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('private');
  });
});
