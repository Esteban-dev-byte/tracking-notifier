import { Shipment } from '../../src/domain/shipment';

const at = (hour: number) => new Date(Date.UTC(2026, 0, 1, hour));

describe('Shipment', () => {
  it('takes the status of its first event', () => {
    const shipment = new Shipment('acme', 'G1');
    shipment.changeStatus('CREADA', at(8));
    expect(shipment.current).toEqual({ status: 'CREADA', since: at(8) });
  });

  it.each(['ENTREGADA', 'DEVUELTA'] as const)('does not change after %s', (finalStatus) => {
    const shipment = new Shipment('acme', 'G1', { status: finalStatus, since: at(8) });

    for (const status of ['CREADA', 'EN_RUTA', 'ENTREGADA', 'DEVUELTA'] as const) {
      expect(() => shipment.changeStatus(status, at(9))).toThrow(
        expect.objectContaining({ code: 'INVALID_TRANSITION' }),
      );
    }
    expect(shipment.current?.status).toBe(finalStatus);
  });

  it('does not move backwards because of a late event', () => {
    const shipment = new Shipment('acme', 'G1', { status: 'EN_RUTA', since: at(10) });
    shipment.changeStatus('CREADA', at(8));
    expect(shipment.current).toEqual({ status: 'EN_RUTA', since: at(10) });
  });

  it('applies a final status even when it arrives late', () => {
    const shipment = new Shipment('acme', 'G1', { status: 'EN_RUTA', since: at(10) });
    shipment.changeStatus('ENTREGADA', at(9));
    expect(shipment.current?.status).toBe('ENTREGADA');
  });
});
