export type DomainErrorCode =
  | 'INVALID_DATA'
  | 'SHIPMENT_NOT_FOUND'
  | 'INVALID_TRANSITION'
  | 'EVENT_ID_REUSED';

export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
