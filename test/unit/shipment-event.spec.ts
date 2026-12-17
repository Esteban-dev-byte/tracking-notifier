import { ShipmentEvent, assertValidOccurrence, isSameEvent } from '../../src/domain/shipment-event';

const now = new Date('2026-01-01T12:00:00Z');

describe('assertValidOccurrence', () => {
  it('tolerates a small clock drift', () => {
    expect(() => assertValidOccurrence(new Date('2026-01-01T12:04:00Z'), now)).not.toThrow();
  });

  it.each([new Date('2026-01-01T12:06:00Z'), new Date('not a date')])('rejects %s', (date) => {
    expect(() => assertValidOccurrence(date, now)).toThrow(
      expect.objectContaining({ code: 'INVALID_DATA' }),
    );
  });
});

describe('isSameEvent', () => {
  const event: ShipmentEvent = {
    tenantId: 'acme',
    trackingNumber: 'G1',
    eventId: 'a',
    status: 'CREADA',
    occurredAt: now,
    note: null,
  };

  it('recognises an identical resend', () => {
    expect(isSameEvent(event, { ...event, occurredAt: new Date(now) })).toBe(true);
  });

  it.each([{ status: 'EN_RUTA' }, { trackingNumber: 'G2' }, { note: 'other' }] as const)(
    'detects a change in %o',
    (change) => expect(isSameEvent(event, { ...event, ...change })).toBe(false),
  );
});
