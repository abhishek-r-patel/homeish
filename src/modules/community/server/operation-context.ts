// Share Community authorization, RPC mapping and push delivery across resident and admin operations.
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
import { COMMUNITY_PAGE_SIZE } from '../schemas/validation-common';
export type CommunityPermission =
  'community:participate' | 'community:moderate';

export type Context = Awaited<ReturnType<typeof buildRequestContext>>;

export async function getContext(
  permission: CommunityPermission,
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'community', permission, write });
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

export function mapCommunityError(error: unknown): never {
  if (error instanceof AppError) throw error;
  const info = rpcError(error);
  if (info?.code === '55P03') {
    throw new ConflictError(
      'invalid_state',
      'This item is busy. Wait a moment, then try again.',
    );
  }
  if (info?.code !== 'P0001') throw error;

  switch (info.message) {
    case 'community_invalid_state':
      throw new ConflictError(
        'invalid_state',
        'This item has changed and cannot be updated that way now. Refresh and retry.',
      );
    case 'community_muted':
      throw new AppError('FORBIDDEN', {
        message: `An administrator has paused your posting in Community${
          info.details ? ` (${info.details.replace(/\.$/, '')})` : ''
        }. You can still read posts and listings.`,
      });
    case 'community_not_member':
      throw new AppError('FORBIDDEN', {
        message: 'Join this group to read and post in it.',
      });
    case 'community_already_reported':
      throw new ConflictError(
        'invalid_state',
        'You or someone from your flat has already reported this.',
      );
    case 'community_own_item':
      throw new ValidationError(
        { form: 'You cannot report something you posted.' },
        'You cannot report something you posted.',
      );
    case 'community_photo_invalid':
      throw new ValidationError(
        {
          photoPaths:
            'A photo could not be attached. Remove it, upload it again and retry.',
        },
        'Check the photos and retry.',
      );
    case 'community_group_archived':
      throw new ConflictError(
        'invalid_state',
        'This group has been archived. Nothing new can be added to it.',
      );
    default:
      throw error;
  }
}

export async function callCommunityRpc<T>(
  context: Context,
  name: string,
  args: Record<string, unknown>,
  schema: z.ZodType<T>,
  failureMessage: string,
): Promise<T> {
  try {
    return await callModuleRpc(context, name, args, schema, failureMessage);
  } catch (error) {
    return mapCommunityError(error);
  }
}

export async function pushFor(context: Context) {
  await sendNotificationPushesForRequest(context.requestId);
}

export function pageOffset(page: number) {
  return (Math.max(1, Math.floor(page)) - 1) * COMMUNITY_PAGE_SIZE;
}

// Resident reads
