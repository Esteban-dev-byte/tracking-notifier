import { randomUUID } from 'node:crypto';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Params } from 'nestjs-pino';

/** Polled every few seconds by other systems: logging them would only add noise. */
const UNLOGGED_PATHS = ['/health', '/metrics'];
const VALID_REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * JSON logs built from a closed list of fields: bodies, headers and query
 * strings are never logged, as they may contain personal data.
 */
export function loggingOptions(level: string): Params {
  return {
    pinoHttp: {
      level,
      genReqId: assignRequestId,
      autoLogging: { ignore: (req: IncomingMessage) => UNLOGGED_PATHS.includes(req.url ?? '') },
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          path: req.url.split('?')[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
        err: serializeError,
      },
    },
  };
}

function assignRequestId(req: IncomingMessage, res: ServerResponse): string {
  const received = req.headers['x-request-id'];
  const id =
    typeof received === 'string' && VALID_REQUEST_ID.test(received) ? received : randomUUID();
  res.setHeader('X-Request-Id', id);
  return id;
}

/** PostgreSQL errors carry row values in `detail`, so it is left out. */
function serializeError(error: Error & { code?: string }) {
  return { type: error.name, code: error.code, message: error.message, stack: error.stack };
}
