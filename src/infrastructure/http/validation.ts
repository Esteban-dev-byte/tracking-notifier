import { ValidationError, ValidationPipe } from '@nestjs/common';

/** Carries one message per broken rule, to be returned as error details. */
export class RequestValidationError extends Error {
  constructor(readonly details: string[]) {
    super('The request contains invalid data');
  }
}

export const createValidationPipe = () =>
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    exceptionFactory: (errors: ValidationError[]) =>
      new RequestValidationError(errors.flatMap((e) => Object.values(e.constraints ?? {}))),
  });
