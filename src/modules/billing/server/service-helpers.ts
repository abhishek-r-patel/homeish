// Billing request authorization and schema parsing shared by workflows.
import 'server-only';
import { z } from 'zod';
import {
  AppError,
  createRequestId,
  ValidationError,
} from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { buildRequestContext } from '../../../core/tenancy/request-context';

type BillingPermission =
  | 'billing:charges:read'
  | 'billing:charges:manage'
  | 'billing:settings:manage'
  | 'billing:bills:read'
  | 'billing:bills:manage'
  | 'billing:ledger:read'
  | 'billing:payments:read'
  | 'billing:payments:manage'
  | 'billing:payments:submit'
  | 'billing:payment_details:read'
  | 'billing:payment_details:manage'
  | 'billing:dues_follow_up:read'
  | 'billing:waivers:review';

export async function getContext(
  permission: BillingPermission,
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'billing', permission, write });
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

export function warnBillingBestEffort(
  context: Awaited<ReturnType<typeof buildRequestContext>>,
  event: string,
) {
  try {
    context.logger.warn(event);
  } catch {
    // Observability failure must not replace a completed Billing result.
  }
}
