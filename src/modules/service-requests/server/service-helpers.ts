// Request authorization and input parsing shared by Service Request workflows.
import 'server-only';
import { z } from 'zod';
import {
  AppError,
  createRequestId,
  ValidationError,
} from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { buildRequestContext } from '../../../core/tenancy/request-context';

type RequestPermission =
  | 'request:list'
  | 'request:create'
  | 'request:categories:manage'
  | 'request:assign'
  | 'request:update'
  | 'request:reject'
  | 'request:close'
  | 'request:rate'
  | 'request:comment'
  | 'request:assignees:list'
  | 'request:report'
  | 'request:upvote'
  | 'request:log'
  | 'request:hold'
  | 'request:priority'
  | 'request:rounds'
  | 'request:rounds:manage'
  | 'request:recheck'
  | 'request:escalation:respond'
  | 'request:repair:participate'
  | 'request:repair:verify';

export async function getContext(
  permission: RequestPermission,
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'service_request',
    permission,
    write,
  });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return { context, societyId: context.societyId };
}

export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  throw new ValidationError(
    Object.fromEntries(
      parsed.error.issues.map((issue) => [
        String(issue.path[0] ?? 'form'),
        issue.message,
      ]),
    ),
  );
}
