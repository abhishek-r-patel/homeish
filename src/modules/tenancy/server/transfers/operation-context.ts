// Share tenancy transfer authorization, society scope and write rate limits.
import 'server-only';
import { AppError, createRequestId } from '../../../../core/errors';
import { authorizeRequest } from '../../../../core/permissions/authorize';
import { enforceRateLimit } from '../../../../core/rate-limit';
import { buildRequestContext } from '../../../../core/tenancy/request-context';

export async function getTransferContext(
  permission: string,
  write = false,
  requestId = createRequestId(),
) {
  const requestContext = await buildRequestContext(requestId);
  authorizeRequest(requestContext, {
    moduleKey: 'tenancy',
    permission,
    write,
  });
  if (!requestContext.societyId) throw new AppError('FORBIDDEN');
  if (write) {
    await enforceRateLimit(
      'otherWritesUserMinute',
      requestContext.userId,
      requestContext.requestId,
    );
  }
  return requestContext;
}

export async function getTransferReadContext() {
  const requestContext = await buildRequestContext(createRequestId());
  authorizeRequest(requestContext, {
    moduleKey: 'tenancy',
    permission: 'tenancy:list',
  });
  if (!requestContext.societyId) throw new AppError('FORBIDDEN');
  return requestContext;
}
