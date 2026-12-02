// Visitor authorization, validation and RPC helpers shared by its workflows.
import { z } from 'zod';
import { invokeUntypedRpc } from '../../../core/db/untyped-rpc';
import {
  AppError,
  createRequestId,
  ValidationError,
} from '../../../core/errors';
import { visitorSettingsSchema } from '../../../core/modules/registry-shared';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { buildRequestContext } from '../../../core/tenancy/request-context';
import { requireIdentifiedGuard } from '../../guards/server/operations';

type VisitorRpcError = { code?: string };

export async function getContext(
  permission:
    | 'visitor:list'
    | 'visitor:create'
    | 'visitor:decide'
    | 'visitor:override'
    | 'visitor:check_in'
    | 'visitor:preapproval:create'
    | 'visitor:preapproval:cancel'
    | 'visitor:frequent:manage'
    | 'visitor:settings:manage'
    | 'visitor:blacklist:read'
    | 'visitor:blacklist:manage',
  write = false,
) {
  const context = await buildRequestContext(createRequestId());
  authorizeRequest(context, { moduleKey: 'visitor', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return { context, societyId: context.societyId };
}

export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new ValidationError(
    Object.fromEntries(
      result.error.issues.map((issue) => [
        String(issue.path[0] ?? 'form'),
        issue.message,
      ]),
    ),
  );
}

function throwRpcError(label: string, error: unknown): never {
  const cause =
    error instanceof Error && error.cause && typeof error.cause === 'object'
      ? (error.cause as VisitorRpcError)
      : {};
  if (cause.code === '42501') throw new AppError('FORBIDDEN');
  if (cause.code === 'P0002') throw new AppError('NOT_FOUND');
  if (cause.code === '23505') {
    throw new AppError('CONFLICT', { reason: 'already_decided' });
  }
  if (cause.code === '23514') {
    throw new AppError('CONFLICT', { reason: 'invalid_state' });
  }
  if (cause.code === '22023') {
    throw new ValidationError({ form: 'Check the visitor details.' });
  }
  if (cause.code === '54000') {
    throw new AppError('CONFLICT', {
      reason: 'limit_reached',
      message: 'This unit already has 50 frequent visitors. Remove one first.',
    });
  }
  throw new Error(label, { cause: error });
}

export async function rpc<T>(
  context: Awaited<ReturnType<typeof buildRequestContext>>,
  name: string,
  args: Record<string, unknown>,
  label: string,
): Promise<T> {
  try {
    return await invokeUntypedRpc<T>(context.db, name, args);
  } catch (error) {
    throwRpcError(label, error);
  }
}

export async function privilegedRpc<T>(operation: Promise<T>, label: string) {
  try {
    return await operation;
  } catch (error) {
    throwRpcError(label, error);
  }
}

export async function currentGuardId(
  context: Awaited<ReturnType<typeof buildRequestContext>>,
  suppliedGuardId?: string,
): Promise<string> {
  if (context.roles.includes('guard')) {
    return (await requireIdentifiedGuard()).id;
  }
  if (context.roles.includes('admin') && suppliedGuardId) {
    return suppliedGuardId;
  }
  throw new AppError('GUARD_NOT_IDENTIFIED');
}

export async function readVisitorSettings(
  context: Awaited<ReturnType<typeof buildRequestContext>>,
  societyId: string,
) {
  const { data, error } = await context.db
    .from('module_configs')
    .select('settings')
    .eq('society_id', societyId)
    .eq('module_key', 'visitor')
    .maybeSingle();
  if (error) {
    throw new Error('Could not load visitor settings.', { cause: error });
  }
  if (!data) {
    throw new Error('Visitor settings were not initialized.');
  }
  const parsed = visitorSettingsSchema.parse(data.settings);
  return {
    approval_timeout_minutes: 3,
    overstay_hours: 12,
    photo_required: false,
    guard_override_allowed: false,
    phone_required: false,
    ...parsed,
  };
}
