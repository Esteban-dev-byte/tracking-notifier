import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { Request, Response } from 'express';
import { DomainError, DomainErrorCode } from '../../domain/errors';
import { RequestValidationError } from './validation';

const HTTP_STATUS_BY_CODE: Record<DomainErrorCode, number> = {
  INVALID_DATA: 400,
  SHIPMENT_NOT_FOUND: 404,
  INVALID_TRANSITION: 409,
  EVENT_ID_REUSED: 409,
};

const CODE_BY_HTTP_STATUS: Record<number, string> = {
  400: 'INVALID_DATA',
  404: 'ROUTE_NOT_FOUND',
  503: 'SERVICE_UNAVAILABLE',
};

interface Failure {
  status: number;
  code: string;
  message: string;
  details?: string[];
}

/** The only place where an error becomes an HTTP response. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const { status, code, message, details = [] } = toFailure(error);

    if (status === 500) this.logger.error({ err: error }, 'unhandled error');

    http
      .getResponse<Response>()
      .status(status)
      .json({
        error: { code, message, details, requestId: String(http.getRequest<Request>().id) },
      });
  }
}

function toFailure(error: unknown): Failure {
  if (error instanceof DomainError) {
    return { status: HTTP_STATUS_BY_CODE[error.code], code: error.code, message: error.message };
  }
  if (error instanceof RequestValidationError) {
    return { status: 400, code: 'INVALID_DATA', message: error.message, details: error.details };
  }
  if (error instanceof HttpException) {
    const status = error.getStatus();
    return { status, code: CODE_BY_HTTP_STATUS[status] ?? 'HTTP_ERROR', message: error.message };
  }
  if (isBodyTooLarge(error)) {
    return { status: 413, code: 'BODY_TOO_LARGE', message: 'The request body is too large' };
  }
  // Details are not exposed: they stay in the logs, linked by the requestId.
  return { status: 500, code: 'INTERNAL_ERROR', message: 'Internal error' };
}

const isBodyTooLarge = (error: unknown) =>
  (error as { type?: string } | null)?.type === 'entity.too.large';
