// Share upload request parsing and owner-society checks.
// Issue owner-scoped upload tokens after verifying module, society and file limits.
import { z } from 'zod';
import { AppError, ValidationError } from '../../../../core/errors';
import type { RequestContext } from '../../../../core/tenancy/request-context';

export function parseFileInput<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  throw new ValidationError({
    body: 'The file request is invalid.',
  });
}

export async function getSociety(context: RequestContext, societyId: string) {
  const { data, error } = await context.db
    .from('societies')
    .select('id, logo_path')
    .eq('id', societyId)
    .maybeSingle();
  if (error) {
    throw new Error('Could not verify the file owner.', { cause: error });
  }
  if (!data) throw new AppError('NOT_FOUND');
  return data;
}

export function canManageSociety(
  context: RequestContext,
  societyId: string,
): void {
  if (
    context.societyId === societyId &&
    context.roles.includes('admin') &&
    context.societyStatus !== 'archived' &&
    context.societyStatus !== 'suspended'
  ) {
    return;
  }
  if (context.isDeveloperAccount) {
    if (!context.mfaVerified) throw new AppError('MFA_REQUIRED');
    return;
  }
  throw new AppError('FORBIDDEN');
}
