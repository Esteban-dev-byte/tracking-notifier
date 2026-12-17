/** Values are in Spanish because they belong to the API contract. */
export const SHIPMENT_STATUSES = ['CREADA', 'EN_RUTA', 'ENTREGADA', 'DEVUELTA'] as const;

export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

const FINAL_STATUSES: readonly ShipmentStatus[] = ['ENTREGADA', 'DEVUELTA'];

export const isFinalStatus = (status: ShipmentStatus): boolean => FINAL_STATUSES.includes(status);
