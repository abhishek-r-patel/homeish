// Authorize P71A operations and share strict RPC error handling.
import 'server-only';

import type { z } from 'zod';
import { AppError, createRequestId } from '../../../core/errors';
import { enforceRateLimit } from '../../../core/rate-limit';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { buildRequestContext } from '../../../core/tenancy/request-context';
import { parseStaffInput } from './operation-context';
import { staffRpc } from './queries';
import { sendNotificationPushesForRequest } from '../../../core/privileged/notification-delivery';

export type StaffCoverPermission =
  | 'staff:summary'
  | 'staff:plan'
  | 'staff:record'
  | 'staff:sign'
  | 'staff:export'
  | 'staff:visits';

export async function getStaffCoverContext(
  permission: StaffCoverPermission,
  write = false,
  requestId?: string,
) {
  const context = await buildRequestContext(requestId ?? createRequestId());
  authorizeRequest(context, { moduleKey: 'staff', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  if (write) {
    await enforceRateLimit(
      'otherWritesUserMinute',
      context.userId,
      context.requestId,
    );
  }
  return { context, societyId: context.societyId };
}

export function parseCoverInput<T>(schema: z.ZodType<T>, input: unknown) {
  return parseStaffInput(schema, input);
}

export async function staffCoverRpc<T>(
  permission: StaffCoverPermission,
  name: string,
  args: Record<string, unknown>,
  schema: z.ZodType<T>,
  label: string,
  options: { requestId?: string; write?: boolean } = {},
) {
  const { context, societyId } = await getStaffCoverContext(
    permission,
    options.write,
    options.requestId,
  );
  const result = await staffRpc(
    context,
    name,
    { p_society_id: societyId, ...args },
    schema,
    label,
  );
  if (options.write) {
    await sendNotificationPushesForRequest(context.requestId).catch(() => {
      context.logger.warn('staff.push_dispatch_failed');
    });
  }
  return { context, result, societyId };
}
