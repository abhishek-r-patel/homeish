// Read billing data with caller permissions and redact database error details.
import 'server-only';
import { z } from 'zod';
import {
  AppError,
  CONFLICT_REASONS,
  ValidationError,
  type ConflictReason,
} from '../../../core/errors';
import { invokeUntypedRpc } from '../../../core/db/untyped-rpc';
import { authorizeRequest } from '../../../core/permissions/authorize';
import type { RequestContext } from '../../../core/tenancy/request-context';
import { paymentDetailsSchema } from '../schemas/validation';

const residentOutstandingSchema = z.array(
  z.object({
    unit_id: z.uuid(),
    outstanding_paise: z.string().regex(/^[1-9]\d*$/),
    next_due_date: z.iso.date(),
  }),
);

const BILLING_CONFLICT_MESSAGES: Partial<Record<ConflictReason, string>> = {
  duplicate_reference: 'This reference was already submitted.',
  not_unpaid: 'Only unpaid bills can be cancelled. Waive the balance instead.',
};

export async function billingRpc<T>(
  context: RequestContext,
  name: string,
  args: Record<string, unknown>,
  schema: z.ZodType<T>,
): Promise<T> {
  let result: unknown;
  try {
    result = await invokeUntypedRpc<unknown>(context.db, name, args);
  } catch (error) {
    const cause = z
      .object({
        code: z.string().optional(),
        hint: z.string().nullish(),
        details: z.string().nullish(),
        message: z.string().nullish(),
      })
      .safeParse(error instanceof Error ? error.cause : null);
    const code = cause.success ? cause.data.code : undefined;
    const hint = cause.success ? cause.data.hint : undefined;
    if (code === '42501') throw new AppError('FORBIDDEN');
    if (code === 'P0002') throw new AppError('NOT_FOUND');
    if (code === '23505') {
      const activePlanOverlap =
        cause.success &&
        cause.data?.message?.includes(
          'billing_payment_plan_bills_active_bill_key',
        );
      const reason =
        CONFLICT_REASONS.find((item) => item === hint) ??
        (cause.success &&
        cause.data?.message?.includes(
          'billing_payments_active_upi_reference_key',
        )
          ? 'duplicate_reference'
          : 'invalid_state');
      throw new AppError('CONFLICT', {
        reason,
        message: activePlanOverlap
          ? 'One or more selected bills already belong to an active plan.'
          : BILLING_CONFLICT_MESSAGES[reason],
      });
    }
    if (code === '22023' || code === '23514' || code === '23502') {
      if (hint === 'occupancy_period_not_started') {
        throw new ValidationError({
          form: 'Wait until the billed month begins to apply occupancy rules.',
        });
      }
      if (hint === 'charge_base_invalid') {
        throw new ValidationError({
          baseChargeTypeId:
            'Choose an active fixed, per-square-foot or custom charge as the base.',
        });
      }
      if (hint === 'charge_base_in_use') {
        throw new ValidationError({
          baseChargeTypeId:
            'Change the percentage charges that use this base first.',
        });
      }
      if (
        hint === 'tenant_move_in_unconfirmed' ||
        hint === 'percent_base_missing' ||
        hint === 'custom_amount_missing'
      ) {
        const detailText = cause.success ? cause.data.details : null;
        let detail: unknown;
        try {
          detail = detailText ? JSON.parse(detailText) : null;
        } catch {
          detail = null;
        }
        const fields = z
          .object({ unit: z.string(), charge: z.string().optional() })
          .safeParse(detail);
        if (fields.success) {
          const { unit, charge } = fields.data;
          if (hint === 'tenant_move_in_unconfirmed')
            throw new ValidationError({
              form: `Confirm the actual tenant move-in date for ${unit} before applying occupancy rules.`,
            });
          if (hint === 'percent_base_missing')
            throw new ValidationError({
              form: `No base charge is available for ${unit} this month. Include the base charge in the run.`,
            });
          if (charge)
            throw new ValidationError({
              form: `Enter the custom amount for ${charge} on ${unit}.`,
            });
        }
      }
      throw new ValidationError({
        form: 'Check the billing details and try again.',
      });
    }
    // Database details can contain payment identifiers or monetary values.
    throw new Error('The billing database operation failed.', {
      cause: { code: code ?? 'unknown' },
    });
  }
  return schema.parse(result);
}

export async function readBillingPaymentDetails(
  context: RequestContext,
  societyId: string,
) {
  authorizeRequest(context, {
    moduleKey: 'billing',
    permission: 'billing:payment_details:read',
  });
  if (context.societyId !== societyId) throw new AppError('FORBIDDEN');
  return billingRpc(
    context,
    'billing_payment_details_get',
    { p_society_id: societyId },
    paymentDetailsSchema.nullable(),
  );
}

export async function readResidentOutstanding(context: RequestContext) {
  authorizeRequest(context, {
    moduleKey: 'billing',
    permission: 'billing:bills:read',
  });
  if (!context.societyId || !context.roles.includes('resident')) {
    throw new AppError('FORBIDDEN');
  }
  return billingRpc(
    context,
    'billing_resident_outstanding',
    { p_society_id: context.societyId },
    residentOutstandingSchema,
  );
}
