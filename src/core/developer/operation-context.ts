// Developer-only operations for society, module and operations consoles.
import { z } from 'zod';
import type { Database, Json } from '../db/database.types';
import { AppError, ValidationError, createRequestId } from '../errors';
import { runUserErasurePrivileged } from '../privileged';
import type { RequestContext } from '../tenancy/request-context';
import { buildRequestContext } from '../tenancy/request-context';

export async function eraseUser(
  context: RequestContext,
  userId: string,
): Promise<void> {
  if (!context.isDeveloper || !context.mfaVerified) {
    throw new AppError('FORBIDDEN');
  }
  const parsedUserId = z.uuid().safeParse(userId);
  if (!parsedUserId.success) {
    throw new ValidationError({ userId: 'Choose a valid user account.' });
  }
  await runUserErasurePrivileged(
    parsedUserId.data,
    context.userId,
    context.requestId,
  );
}

export async function requireDeveloperContext(
  requestId = createRequestId(),
): Promise<RequestContext> {
  const context = await buildRequestContext(requestId);
  if (!context.isDeveloperAccount) {
    throw new AppError('FORBIDDEN');
  }
  if (!context.mfaVerified) {
    throw new AppError('MFA_REQUIRED');
  }
  return context;
}

export function throwDatabaseError(error: {
  code?: string;
  message: string;
}): never {
  if (error.code === '42501') throw new AppError('FORBIDDEN');
  if (error.code === '28000') throw new AppError('SESSION_EXPIRED');
  if (error.code === 'P0002') throw new AppError('NOT_FOUND');
  if (error.code === '23505') {
    throw new AppError('CONFLICT', { reason: 'invalid_state' });
  }
  if (error.code === '22023' || error.code === '23514') {
    throw new ValidationError({ form: 'Check the details and try again.' });
  }
  throw new Error('The developer operation could not be completed.', {
    cause: error,
  });
}

export type DeveloperFunction = keyof Database['public']['Functions'];

export async function rpc<Name extends DeveloperFunction>(
  context: RequestContext,
  name: Name,
  args: Database['public']['Functions'][Name]['Args'],
): Promise<Database['public']['Functions'][Name]['Returns']> {
  const result = await context.db.rpc(name, args);
  if (result.error) throwDatabaseError(result.error);
  return result.data;
}

export function toJson(value: unknown): Json {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (Array.isArray(value)) return value.map(toJson);
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, toJson(child)]),
    );
  }
  throw new Error('Module settings must be valid JSON.');
}
