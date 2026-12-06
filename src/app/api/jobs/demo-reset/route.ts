// Authenticate the P61 demo-reset scheduler and run this deployment's demo only.
import { createHash, timingSafeEqual } from 'node:crypto';
import { serverEnvironment } from '@/core/config/server-env';
import { runScheduledDemoReset } from '@/core/demo/reset';
import {
  AppError,
  REQUEST_ID_HEADER,
  createRequestId,
  errorHttpStatus,
  failureEnvelope,
  successEnvelope,
} from '@/core/errors';
import { logUnexpectedError } from '@/core/logging/error-logger';

function isAuthorized(request: Request) {
  const secret = serverEnvironment.server.CRON_SECRET;
  const match = request.headers
    .get('authorization')
    ?.match(/^Bearer ([^\s]+)$/);
  if (!secret || !match) return false;
  const actual = createHash('sha256').update(match[1]).digest();
  const expected = createHash('sha256').update(secret).digest();
  return timingSafeEqual(actual, expected);
}

async function handle(request: Request) {
  const requestId = createRequestId(request.headers.get(REQUEST_ID_HEADER));
  const headers = {
    'Cache-Control': 'no-store',
    [REQUEST_ID_HEADER]: requestId,
  };
  if (!isAuthorized(request)) {
    const error = new AppError('UNAUTHENTICATED');
    return Response.json(failureEnvelope(error), {
      headers,
      status: errorHttpStatus(error.code),
    });
  }
  try {
    const result = await runScheduledDemoReset(requestId);
    return Response.json(successEnvelope(result), { headers });
  } catch (error) {
    const referenceId = await logUnexpectedError(error, {
      requestId,
      route: '/api/jobs/demo-reset',
      severity: 'critical',
      source: 'job',
    });
    const failure = new AppError('INTERNAL_ERROR', { referenceId });
    return Response.json(failureEnvelope(failure), {
      headers,
      status: errorHttpStatus(failure.code),
    });
  }
}

export function GET(request: Request) {
  return handle(request);
}

export function POST(request: Request) {
  return handle(request);
}
