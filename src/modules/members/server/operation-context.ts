// Share validated tenant checks for member, household and profile operations.
import 'server-only';
import { z } from 'zod';
import {
  AppError,
  createRequestId,
  ValidationError,
} from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { buildRequestContext } from '../../../core/tenancy/request-context';

export const memberRoleSchema = z.enum([
  'admin',
  'committee',
  'guard',
  'hk_supervisor',
  'resident',
]);

export async function getMembershipContext(
  permission: 'membership:read' | 'membership:manage',
  write = false,
) {
  const context = await buildRequestContext(createRequestId());
  authorizeRequest(context, { moduleKey: 'core', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return { context, societyId: context.societyId };
}

export async function getHouseholdContext(
  permission: 'household:read' | 'household:manage',
  write = false,
) {
  const context = await buildRequestContext(createRequestId());
  authorizeRequest(context, { moduleKey: 'core', permission, write });
  return context;
}

export function parseMemberForm<T>(
  schema: z.ZodType<T>,
  formData: FormData,
): T {
  const values = Object.fromEntries(
    [...formData.entries()].filter(([name]) => !name.startsWith('$ACTION_')),
  );
  const parsed = schema.safeParse(values);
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

export function parseMemberRoles(
  value: FormDataEntryValue[],
): z.infer<typeof memberRoleSchema>[] {
  const parsed = z.array(memberRoleSchema).min(1).safeParse(value);
  if (parsed.success) return [...new Set(parsed.data)];
  throw new ValidationError({ roles: 'Choose at least one valid role.' });
}

export function raiseMemberRpcError(
  label: string,
  error: { code?: string; message: string } | null,
): void {
  if (!error) return;
  if (error.code === '42501') throw new AppError('FORBIDDEN');
  if (error.code === 'P0002') throw new AppError('NOT_FOUND');
  if (error.code === '23505' || error.code === '23514') {
    throw new AppError('CONFLICT', {
      reason: 'invalid_state',
      message:
        error.code === '23514' &&
        error.message === 'Tenant access requires a completed move-in workflow.'
          ? 'Use Move-in / Move-out for this tenant. Complete their move-in before granting unit access; for a transfer, complete move-out first and request move-in to the new unit.'
          : 'This change conflicts with the current society records.',
    });
  }
  if (error.code === '22023') {
    throw new ValidationError({ form: error.message });
  }
  throw new Error(label, { cause: error });
}
