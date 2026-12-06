// Share authorization, RPC error mapping and push delivery for meeting operations.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc } from '../../../core/db/validated-rpc';
import {
  AppError,
  ConflictError,
  createRequestId,
  ValidationError,
} from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { sendNotificationPushesForRequest } from '../../../core/privileged/notification-delivery';
import { enforceRateLimit } from '../../../core/rate-limit';
import { buildRequestContext } from '../../../core/tenancy/request-context';
type MeetingPermission =
  'meeting:attend' | 'meeting:list' | 'meeting:minutes' | 'meeting:manage';

type Context = Awaited<ReturnType<typeof buildRequestContext>>;

export async function getContext(
  permission: MeetingPermission,
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'meeting', permission, write });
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

export function isManagement(context: Context) {
  return context.roles.some((role) => role === 'admin' || role === 'committee');
}

function rpcError(error: unknown) {
  let current = error;
  for (let depth = 0; depth < 3; depth += 1) {
    if (typeof current !== 'object' || current === null) return null;
    const record = current as {
      cause?: unknown;
      code?: unknown;
      message?: unknown;
      details?: unknown;
    };
    if (typeof record.code === 'string') {
      return {
        code: record.code,
        message: typeof record.message === 'string' ? record.message : '',
        details: typeof record.details === 'string' ? record.details : '',
      };
    }
    current = record.cause;
  }
  return null;
}

export const MEETING_READINESS_MESSAGES: Readonly<Record<string, string>> = {
  title_missing: 'Add a title.',
  time_invalid:
    'Choose a future start time and an end time within 24 hours after it.',
  place_missing: 'Add a venue or an online meeting link.',
  agenda_missing: 'Add at least one agenda item.',
  invitees_empty: 'No one would be invited. Check the invitee list.',
};

export function mapMeetingError(error: unknown): never {
  if (error instanceof AppError) throw error;
  const info = rpcError(error);
  if (info?.code === '55P03') {
    throw new ConflictError(
      'invalid_state',
      'This meeting is busy. Wait a moment, then try again.',
    );
  }
  if (info?.code !== 'P0001') throw error;

  switch (info.message) {
    case 'meeting_invalid_state':
      throw new ConflictError(
        'invalid_state',
        'This meeting is not in a state that allows this action. Refresh and retry.',
      );
    case 'meeting_checkin_closed':
      throw new ConflictError(
        'invalid_state',
        'Self check-in is not open for this meeting right now.',
      );
    case 'meeting_checkin_window':
      throw new ConflictError(
        'invalid_state',
        'Check-in can open from one hour before the start until the meeting ends.',
      );
    case 'meeting_poll_unavailable':
      throw new ConflictError(
        'invalid_state',
        'That poll cannot be linked. Polls may be turned off, or the poll was cancelled.',
      );
    case 'meeting_document_unavailable':
      throw new ConflictError(
        'invalid_state',
        'Documents is turned off or the document was not found.',
      );
    case 'meeting_not_invited':
      throw new AppError('FORBIDDEN');
    case 'meeting_owner_ineligible':
      throw new ValidationError(
        {
          ownerMembershipId:
            'Choose an active member who is allowed to own action items.',
        },
        'This person cannot own action items.',
      );
    case 'meeting_not_ready': {
      const keys = info.details
        .split(',')
        .map((key) => key.trim())
        .filter(Boolean);
      throw new ValidationError(
        Object.fromEntries(
          (keys.length > 0 ? keys : ['form']).map((key) => [
            key,
            MEETING_READINESS_MESSAGES[key] ?? 'Check the meeting details.',
          ]),
        ),
        'This meeting needs a few changes before it can be scheduled.',
      );
    }
    default:
      throw error;
  }
}

export async function callMeetingRpc<T>(
  context: Context,
  name: string,
  args: Record<string, unknown>,
  schema: z.ZodType<T>,
  failureMessage: string,
): Promise<T> {
  try {
    return await callModuleRpc(context, name, args, schema, failureMessage);
  } catch (error) {
    return mapMeetingError(error);
  }
}

export async function pushFor(context: Context) {
  await sendNotificationPushesForRequest(context.requestId);
}

export async function getActionContext(write: boolean, requestId: string) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'meeting',
    permission: isManagement(context) ? 'meeting:list' : 'meeting:attend',
    write,
  });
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
