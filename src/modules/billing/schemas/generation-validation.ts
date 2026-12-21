// Validate bill previews, estimates and generation completion.

import { z } from 'zod';
import { MAX_MONEY_PAISE, rupeesSchema } from './validation';

const timestamp = z.iso.datetime({ offset: true });
const moneyPaiseSchema = z.number().int().positive().max(MAX_MONEY_PAISE);
const paiseText = z.string().regex(/^\d+$/);
const chargeMethodSchema = z.enum([
  'fixed',
  'per_sqft',
  'custom',
  'percent_of_charge',
]);
const occupancySchema = z.enum(['owner', 'tenant', 'vacant']);
export const billingPreviewInputSchema = z
  .object({
    periodStart: z.iso.date().refine((value) => value.endsWith('-01'), {
      message: 'Choose the first day of a billing month.',
    }),
    unitIds: z.array(z.uuid()).min(1).max(1000),
    chargeTypeIds: z.array(z.uuid()).min(1).max(100),
    customAmounts: z
      .array(
        z.object({
          unitId: z.uuid(),
          chargeTypeId: z.uuid(),
          amountRupees: z.string().trim().max(32),
        }),
      )
      .max(100000),
  })
  .strict()
  .transform((input, context) => {
    const customAmounts = input.customAmounts.map((item, index) => {
      const parsed = rupeesSchema.safeParse(item.amountRupees);
      if (!parsed.success) {
        context.addIssue({
          code: 'custom',
          path: ['customAmounts', index, 'amountRupees'],
          message: parsed.error.issues[0]?.message ?? 'Enter a valid amount.',
        });
        return null;
      }
      return {
        unit_id: item.unitId,
        charge_type_id: item.chargeTypeId,
        amount_paise: parsed.data,
      };
    });
    if (new Set(input.unitIds).size !== input.unitIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['unitIds'],
        message: 'Remove duplicate units.',
      });
    }
    if (new Set(input.chargeTypeIds).size !== input.chargeTypeIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['chargeTypeIds'],
        message: 'Remove duplicate charge types.',
      });
    }
    return {
      period_start: input.periodStart,
      unit_ids: input.unitIds,
      charge_type_ids: input.chargeTypeIds,
      custom_amounts: customAmounts.filter(
        (item): item is NonNullable<typeof item> => item !== null,
      ),
    };
  });

export const billingPreviewSchema = z.object({
  society_id: z.uuid(),
  period_start: z.iso.date(),
  due_date: z.iso.date(),
  unit_count: z.number().int().min(1).max(1000),
  line_count: z.number().int().min(0),
  new_line_count: z.number().int().min(0),
  new_total_paise: z.string().regex(/^\d+$/),
  lines: z.array(
    z.object({
      unit_id: z.uuid(),
      unit_number: z.string(),
      charge_type_id: z.uuid(),
      charge_name: z.string(),
      method: chargeMethodSchema,
      amount_paise: moneyPaiseSchema,
      already_generated: z.boolean(),
    }),
  ),
  skipped: z.array(
    z.object({
      unit_id: z.uuid(),
      unit_number: z.string(),
      charge_type_id: z.uuid(),
      charge_name: z.string(),
      reason: z.enum(['not_eligible', 'not_applicable', 'rounds_to_zero']),
    }),
  ),
  preview_hash: z.string().regex(/^[a-f0-9]{32}$/),
});

export const billingEstimateInputSchema = z
  .object({
    areaSqft: z
      .string()
      .trim()
      .regex(
        /^\d{1,6}(?:\.\d{1,2})?$/,
        'Enter an area in square feet with up to two decimals.',
      )
      .transform(Number)
      .pipe(z.number().positive()),
    occupancy: occupancySchema,
    customAmounts: z
      .array(
        z
          .object({
            chargeTypeId: z.uuid(),
            amountRupees: rupeesSchema,
          })
          .strict(),
      )
      .max(100),
    months: z.number().int().min(1).max(12).default(1),
    unitId: z.uuid().nullable().default(null),
    periodStart: z.iso
      .date()
      .refine((value) => value.endsWith('-01'))
      .nullable()
      .default(null),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.unitId === null) !== (value.periodStart === null)) {
      context.addIssue({
        code: 'custom',
        message: 'Choose a flat and billing month together.',
      });
    }
    if (value.unitId !== null && value.months !== 1) {
      context.addIssue({
        code: 'custom',
        path: ['months'],
        message: 'A dated adopted-rate estimate covers one month.',
      });
    }
  });

export const billingEstimateSchema = z.object({
  area_sqft: z.string(),
  occupancy: occupancySchema,
  lines: z.array(
    z.object({
      charge_type_id: z.uuid(),
      charge_name: z.string(),
      amount_paise: moneyPaiseSchema,
    }),
  ),
  skipped: z.array(
    z.object({
      charge_type_id: z.uuid(),
      charge_name: z.string(),
      reason: z.enum([
        'not_eligible',
        'not_applicable',
        'rounds_to_zero',
        'no_amount',
        'base_excluded',
      ]),
    }),
  ),
  total_paise: paiseText,
  months: z.number().int().min(1).max(12),
  fund_breakdown: z.array(
    z.object({
      fund_id: z.uuid().nullable(),
      fund_name: z.string().nullable(),
      monthly_paise: z.string().regex(/^\d+$/),
      preview_paise: z
        .string()
        .regex(/^\d+$/)
        .refine((value) => BigInt(value) <= BigInt(MAX_MONEY_PAISE)),
    }),
  ),
});

export const billingGenerationResultSchema = z.object({
  job_id: z.uuid(),
  period_start: z.iso.date(),
  due_date: z.iso.date(),
  generated_bill_count: z.number().int().nonnegative(),
  generated_line_count: z.number().int().nonnegative(),
  already_generated_count: z.number().int().nonnegative(),
  total_paise: z.string().regex(/^\d+$/),
});
export const billingGenerationCompletionSchema = z.object({
  id: z.uuid(),
  period_start: z.iso.date(),
  generated_bill_count: z.number().int().nonnegative(),
  generated_line_count: z.number().int().nonnegative(),
  already_generated_count: z.number().int().nonnegative(),
  total_paise: z.string().regex(/^\d+$/),
});

export const billingBillSchema = z.object({
  id: z.uuid(),
  unit_id: z.uuid(),
  unit_number: z.string().optional(),
  kind: z.enum(['regular', 'fine', 'late_fee', 'interest', 'opening_dues']),
  title: z.string(),
  period_start: z.iso.date(),
  due_date: z.iso.date(),
  total_paise: moneyPaiseSchema,
  paid_paise: z.number().int().nonnegative().max(MAX_MONEY_PAISE),
  waived_paise: z.number().int().nonnegative().max(MAX_MONEY_PAISE),
  status: z.enum(['cancelled', 'paid', 'waived', 'partially_paid', 'due']),
  cancelled_at: timestamp.nullable(),
  outstanding_paise: z.number().int().nonnegative().max(MAX_MONEY_PAISE),
  has_lines: z.boolean().optional(),
});

export const billingBillDetailsSchema = billingBillSchema.extend({
  society_id: z.uuid(),
  related_bill_id: z.uuid().nullable(),
  cancelled_by: z.uuid().nullable(),
  cancel_reason: z.string().nullable(),
  created_at: timestamp,
  created_by: z.uuid().nullable(),
  unit_number: z.string(),
  unit_label: z.string(),
  society_name: z.string(),
  society_address: z.string(),
  status: z.enum(['cancelled', 'paid', 'waived', 'partially_paid', 'due']),
  lines: z.array(
    z.object({
      id: z.uuid(),
      charge_type_id: z.uuid().nullable(),
      description: z.string(),
      amount_paise: moneyPaiseSchema,
    }),
  ),
});

export const billingLedgerEntrySchema = z.object({
  id: z.string().regex(/^[1-9]\d*$/),
  unit_id: z.uuid(),
  kind: z.enum(['bill', 'payment', 'waiver', 'adjustment']),
  direction: z.enum(['debit', 'credit']),
  amount_paise: moneyPaiseSchema,
  bill_id: z.uuid().nullable(),
  payment_id: z.uuid().nullable(),
  reason: z.string().nullable(),
  created_at: timestamp,
  balance_paise: z.string().regex(/^-?\d+$/),
});

export type BillingEstimate = z.infer<typeof billingEstimateSchema>;
export type BillingPreviewInput = z.input<typeof billingPreviewInputSchema>;
export type BillingPreview = z.infer<typeof billingPreviewSchema>;

export const maintenanceScheduleReviewSchema = z.array(
  z.object({
    id: z.uuid(),
    scenario_version_id: z.uuid(),
    scenario_name: z.string(),
    revision: z.number().int().positive(),
    charge_type_id: z.uuid(),
    charge_name: z.string(),
    covered_months: z.array(z.iso.date()).min(1).max(12),
    status: z.enum(['prepared', 'active', 'superseded', 'returned']),
    approved_on: z.iso.date(),
    approval_reference: z.string(),
    channel: z.enum(['in_app', 'external']).nullable(),
    announced_on: z.iso.date().nullable(),
    communication_reference: z.string().nullable(),
    affected_unit_count: z.number().int().positive().nullable(),
    budget_stale: z.boolean(),
  }),
);
export type MaintenanceScheduleReview = z.infer<
  typeof maintenanceScheduleReviewSchema
>;

export const maintenanceSchedulePrepareInputSchema = z
  .object({
    versionId: z.uuid(),
    mappings: z
      .array(
        z.object({
          chargeTypeId: z.uuid(),
          months: z.array(z.iso.date()).min(1).max(12),
        }),
      )
      .min(1)
      .max(100),
    clientRequestId: z.uuid(),
  })
  .strict();

export const maintenanceScheduleCommunicationInputSchema = z
  .object({
    versionId: z.uuid(),
    channel: z.enum(['in_app', 'external']),
    announcedOn: z.iso.date(),
    reference: z.string().trim().max(200),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.channel === 'external' && value.reference.length < 2) {
      context.addIssue({
        code: 'custom',
        path: ['reference'],
        message: 'Enter the short outside communication reference.',
      });
    }
  });

export const maintenanceScheduleReturnInputSchema = z
  .object({
    versionId: z.uuid(),
    chargeTypeId: z.uuid(),
    channel: z.enum(['in_app', 'external']),
    communicatedOn: z.iso.date(),
    reference: z.string().trim().min(2).max(200),
    clientRequestId: z.uuid(),
  })
  .strict();

export const billingMaintenanceBreakdownSchema = z.array(
  z.object({
    bill_line_id: z.uuid(),
    charge_type_id: z.uuid(),
    charge_name: z.string(),
    month_start: z.iso.date(),
    basis: z.enum(['equal', 'area', 'mixed', 'custom', 'percent_of_charge']),
    amount_paise: z.string().regex(/^\d+$/),
    area_sqft: z.string().nullable(),
    exact_numerator: z.string().regex(/^\d+$/),
    exact_denominator: z.string().regex(/^[1-9]\d*$/),
    balancing_adjustment_paise: z.number().int(),
    exempt: z.boolean(),
    exemption_funding_paise: z.string().regex(/^\d+$/),
    provisional: z.boolean(),
    occupancy: z.enum(['owner', 'tenant', 'vacant']),
    approval_reference: z.string(),
    approval_on: z.iso.date(),
  }),
);
