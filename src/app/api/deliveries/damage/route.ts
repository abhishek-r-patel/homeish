// Issue guarded damage-upload tokens or stream one privately authorised photo.
import {
  AppError,
  createRequestId,
  errorHttpStatus,
  failureEnvelope,
  REQUEST_ID_HEADER,
} from '@/core/errors';
import { isSameOrigin, readFileRequestBody } from '@/core/files/http';
import { logUnexpectedError } from '@/core/logging/error-logger';
import {
  downloadAuthorizedDeliveryDamage,
  issueDeliveryDamageUpload,
} from '@/modules/delivery/server/damage-files';

export async function POST(request: Request) {
  const requestId = createRequestId(request.headers.get(REQUEST_ID_HEADER));
  try {
    if (!isSameOrigin(request)) throw new AppError('FORBIDDEN');
    const body = await readFileRequestBody(request);
    if (
      typeof body === 'object' &&
      body !== null &&
      Reflect.get(body, 'operation') === 'issue'
    ) {
      const result = await issueDeliveryDamageUpload(body, requestId);
      return Response.json(
        { ok: true, data: result },
        {
          headers: {
            [REQUEST_ID_HEADER]: requestId,
            'Cache-Control': 'private, no-store',
          },
        },
      );
    }
    const file = await downloadAuthorizedDeliveryDamage(body);
    return new Response(file.bytes, {
      headers: {
        [REQUEST_ID_HEADER]: requestId,
        'Cache-Control': 'private, no-store',
        'Content-Type': file.contentType,
        'Content-Length': String(file.sizeBytes),
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    const appError =
      error instanceof AppError
        ? error
        : new AppError('INTERNAL_ERROR', {
            referenceId: await logUnexpectedError(
              new Error('Delivery damage operation failed.'),
              {
                requestId,
                route: '/api/deliveries/damage',
                source: 'server',
              },
            ),
          });
    return Response.json(failureEnvelope(appError), {
      status: errorHttpStatus(appError.code),
      headers: {
        [REQUEST_ID_HEADER]: requestId,
        'Cache-Control': 'private, no-store',
      },
    });
  }
}
