// Share guard permission, PIN, roster and gate-setting server contracts.
import 'server-only';
import { z } from 'zod';
import {
  AppError,
  createRequestId,
  ValidationError,
} from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { buildRequestContext } from '../../../core/tenancy/request-context';

export const guardIdSchema = z.string().uuid();
export interface GuardRosterItem {
  id: string;
  name: string;
  membership_id: string | null;
  active: boolean;
}
export interface GuardDutyState {
  mode: 'individual' | 'shared';
  identification: 'pick_name' | 'pin';
  currentGuard: { id: string; name: string } | null;
  guards: readonly Pick<GuardRosterItem, 'id' | 'name'>[];
  languagePreference: 'en' | 'hi';
  isHindiEnabled: boolean;
}

export async function getGuardContext(
  permission:
    | 'guards:manage'
    | 'guards:read'
    | 'gate:settings'
    | 'gate_contacts:read'
    | 'gate_contacts:manage'
    | 'guard:identify'
    | 'contacts:read',
  write = false,
) {
  const context = await buildRequestContext(createRequestId());
  authorizeRequest(context, { moduleKey: 'core', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return { context, societyId: context.societyId };
}

export function parseGuardForm<T>(schema: z.ZodType<T>, formData: FormData): T {
  const parsed = schema.safeParse(
    Object.fromEntries(
      [...formData.entries()].filter(([name]) => !name.startsWith('$ACTION_')),
    ),
  );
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

export function raiseGuardRpcError(
  label: string,
  error: { code?: string; message: string } | null,
): void {
  if (!error) return;
  if (error.code === '42501') throw new AppError('FORBIDDEN');
  if (error.code === 'P0002') throw new AppError('NOT_FOUND');
  if (error.code === '23505' || error.code === '23514') {
    throw new AppError('CONFLICT', {
      reason: 'invalid_state',
      message: error.message,
    });
  }
  if (error.code === '22023') {
    throw new ValidationError({ form: error.message });
  }
  throw new Error(label, { cause: error });
}

export async function getGateConfig(
  context: Awaited<ReturnType<typeof buildRequestContext>>,
) {
  if (!context.societyId) throw new AppError('FORBIDDEN');
  const { data, error } = await context.db
    .from('societies')
    .select('gate_login_mode, guard_identification')
    .eq('id', context.societyId)
    .single();
  if (error) {
    throw new Error('Could not load gate settings.', { cause: error });
  }
  if (
    (data.gate_login_mode !== 'individual' &&
      data.gate_login_mode !== 'shared') ||
    (data.guard_identification !== 'pick_name' &&
      data.guard_identification !== 'pin')
  ) {
    throw new Error('The society has unsupported gate settings.');
  }
  return {
    mode: data.gate_login_mode,
    identification: data.guard_identification,
  } as const;
}
