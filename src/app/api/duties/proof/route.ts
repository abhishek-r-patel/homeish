// Stream one privately authorised Duty proof with no reusable URL.
import {
  AppError,
  createRequestId,
  errorHttpStatus,
  failureEnvelope,
  REQUEST_ID_HEADER,
} from '@/core/errors';
import { readFileRequestBody, isSameOrigin } from '@/core/files/http';
import { logUnexpectedError } from '@/core/logging/error-logger';
import { buildRequestContext } from '@/core/tenancy/request-context';
import { authorizeDutyProofView } from '@/core/duties/evidence';
import { downloadDutyProofPrivileged } from '@/core/privileged/duty-files';

export async function POST(request: Request) {
  const requestId = createRequestId(request.headers.get(REQUEST_ID_HEADER));
  try {
    if (!isSameOrigin(request)) throw new AppError('FORBIDDEN');
    const body = await readFileRequestBody(request);
    const context = await buildRequestContext(requestId);
    const file = await authorizeDutyProofView(context, body);
    const data = await downloadDutyProofPrivileged(file.path, file.size_bytes);
    return new Response(data, {
      headers: {
        [REQUEST_ID_HEADER]: requestId,
        'Cache-Control': 'private, no-store',
        'Content-Type': file.content_type,
        'Content-Length': String(file.size_bytes),
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
      },
    });
  } catch (error) {
    const appError =
      error instanceof AppError
        ? error
        : new AppError(
            'INTERNAL_ERROR',
            error instanceof Error
              ? {
                  referenceId: await logUnexpectedError(
                    new Error('Duty proof streaming failed.'),
                    { requestId, route: '/api/duties/proof', source: 'server' },
                  ),
                }
              : {},
          );
    return Response.json(failureEnvelope(appError), {
      status: errorHttpStatus(appError.code),
      headers: {
        [REQUEST_ID_HEADER]: requestId,
        'Cache-Control': 'private, no-store',
      },
    });
  }
}
