// Share billing settings, exact monetary input and setup contracts across boundaries.
import { z } from 'zod';

export const MAX_MONEY_PAISE = Number.MAX_SAFE_INTEGER;
export const UPI_ID_PATTERN =
  /^[a-zA-Z0-9][a-zA-Z0-9._-]*@[a-zA-Z0-9][a-zA-Z0-9.-]*$/;

const days = z.number().int().min(0).max(2147483647);
export const billingSettingsSchema = z
  .object({
    due_day_of_month: z
      .union([z.number().int().min(1).max(31), z.literal('last_day')])
      .optional(),
    rounding: z.enum(['paise', 'rupee']).optional(),
    grace_days: days.optional(),
    late_fee: z
      .discriminatedUnion('type', [
        z
          .object({
            type: z.literal('flat'),
            value: z.number().int().positive().max(MAX_MONEY_PAISE),
          })
          .strict(),
        z
          .object({
            type: z.literal('percent'),
            value: z.number().positive().max(100).multipleOf(0.01),
          })
          .strict(),
      ])
      .nullable()
      .optional(),
    reminders: z
      .object({
        before_due_days: days,
        on_due: z.boolean(),
        overdue_every_days: days.min(1),
      })
      .strict()
      .optional(),
    pending_confirmation_alert_days: days.min(1).optional(),
    bill_email_on_publish: z.boolean().optional(),
    correction_committee_alert: z.boolean().optional(),
    waiver_committee_approval: z.boolean().optional(),
  })
  .strict();

export const DEFAULT_BILLING_SETTINGS = {
  due_day_of_month: 10,
  rounding: 'rupee',
  grace_days: 5,
  late_fee: null,
  reminders: { before_due_days: 3, on_due: true, overdue_every_days: 7 },
  pending_confirmation_alert_days: 3,
  bill_email_on_publish: true,
  correction_committee_alert: false,
  waiver_committee_approval: false,
} satisfies Required<z.infer<typeof billingSettingsSchema>>;

export const rupeesSchema = z
  .string()
  .trim()
  .max(32)
  .regex(/^\d+(?:\.\d{1,2})?$/, 'Enter rupees with at most two decimal places.')
  .transform((value, context) => {
    const [whole = '', fraction = ''] = value.split('.');
    const paise = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0'));
    if (paise < BigInt(1) || paise > BigInt(MAX_MONEY_PAISE)) {
      context.addIssue({
        code: 'custom',
        message: 'Enter a positive amount within the supported range.',
      });
      return z.NEVER;
    }
    return Number(paise);
  });

const timestamp = z.iso.datetime({ offset: true });
const chargeMethodSchema = z.enum([
  'fixed',
  'per_sqft',
  'custom',
  'percent_of_charge',
]);
const eligibilitySchema = z.enum(['all', 'owner', 'tenant']);
const percentSchema = rupeesSchema.refine((value) => value <= 10000, {
  message: 'Enter a percentage from 0.01 to 100.',
});
export const chargeFormSchema = z
  .object({
    id: z.uuid().nullable(),
    name: z.string().trim().min(2).max(120),
    method: chargeMethodSchema,
    amountRupees: z.string().trim().max(32),
    eligibility: eligibilitySchema.default('all'),
    percentRate: z.string().trim().max(32).default(''),
    baseChargeTypeId: z.uuid().nullable().default(null),
    active: z.boolean(),
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.method === 'percent_of_charge') {
      if (!input.baseChargeTypeId || input.baseChargeTypeId === input.id) {
        context.addIssue({
          code: 'custom',
          path: ['baseChargeTypeId'],
          message: 'Choose a different base charge.',
        });
      }
      if (!percentSchema.safeParse(input.percentRate).success) {
        context.addIssue({
          code: 'custom',
          path: ['percentRate'],
          message: 'Enter a percentage from 0.01 to 100.',
        });
      }
      if (input.amountRupees) {
        context.addIssue({
          code: 'custom',
          path: ['amountRupees'],
          message: 'Percentage charges do not use a fixed amount.',
        });
      }
      return;
    }
    if (input.baseChargeTypeId || input.percentRate) {
      context.addIssue({
        code: 'custom',
        path: ['percentRate'],
        message: 'Only percentage charges use a base charge and percentage.',
      });
    }
    if (input.method === 'custom') {
      if (input.amountRupees !== '') {
        context.addIssue({
          code: 'custom',
          path: ['amountRupees'],
          message: 'Custom charges use amounts entered during bill generation.',
        });
      }
    } else {
      const amount = rupeesSchema.safeParse(input.amountRupees);
      if (!amount.success) {
        context.addIssue({
          code: 'custom',
          path: ['amountRupees'],
          message: amount.error.issues[0]?.message ?? 'Enter a valid amount.',
        });
      }
    }
  })
  .transform(({ amountRupees, percentRate, ...input }) => ({
    ...input,
    amountPaise:
      input.method === 'fixed' || input.method === 'per_sqft'
        ? rupeesSchema.parse(amountRupees)
        : null,
    percentBasisPoints:
      input.method === 'percent_of_charge'
        ? percentSchema.parse(percentRate)
        : null,
  }));

export const paymentDetailsInputSchema = z
  .object({
    upiId: z
      .string()
      .trim()
      .min(5)
      .max(100)
      .regex(UPI_ID_PATTERN, 'Enter a UPI ID in name@handle format.'),
    payeeName: z.string().trim().min(2).max(100),
    qrPath: z.string().min(1).max(500).nullable(),
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict();

export const chargeTypeSchema = z.object({
  id: z.uuid(),
  society_id: z.uuid(),
  name: z.string(),
  method: chargeMethodSchema,
  amount_paise: z.number().int().positive().max(MAX_MONEY_PAISE).nullable(),
  eligibility: eligibilitySchema,
  base_charge_type_id: z.uuid().nullable(),
  percent_basis_points: z.number().int().min(1).max(10000).nullable(),
  active: z.boolean(),
  updated_at: timestamp,
});
export const paymentDetailsSchema = z.object({
  society_id: z.uuid(),
  upi_id: z.string(),
  payee_name: z.string(),
  qr_path: z.string().nullable(),
  updated_at: timestamp,
  updated_by: z.uuid(),
  updated_by_name: z.string(),
});

const moneyPaiseSchema = z.number().int().positive().max(MAX_MONEY_PAISE);

export const billingSettingsUpdateInputSchema = z
  .object({
    dueDay: z
      .union([
        z.literal('last_day'),
        z.string().regex(/^(?:[1-9]|[12][0-9]|3[01])$/),
      ])
      .transform((value): number | 'last_day' =>
        value === 'last_day' ? 'last_day' : Number(value),
      ),
    rounding: z.enum(['rupee', 'paise']),
    billEmailOnPublish: z.boolean(),
    correctionCommitteeAlert: z.boolean(),
    waiverCommitteeApproval: z.boolean(),
    expectedUpdatedAt: timestamp,
  })
  .strict();

export const billingInterestRateInputSchema = z
  .object({
    mode: z.enum(['late_fee', 'interest', 'both']),
    ratePercent: z
      .string()
      .trim()
      .max(6)
      .nullable()
      .transform((value, context) => {
        if (value === null || value === '') return null;
        if (!/^(?:\d{1,2})(?:\.\d{1,2})?$/.test(value)) {
          context.addIssue({
            code: 'custom',
            message: 'Enter a yearly rate up to 24% with at most two decimals.',
          });
          return z.NEVER;
        }
        const [whole = '', fraction = ''] = value.split('.');
        const basisPoints =
          Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
        if (basisPoints <= 0 || basisPoints > 2400) {
          context.addIssue({
            code: 'custom',
            message: 'Enter a yearly rate above 0% and at most 24%.',
          });
          return z.NEVER;
        }
        return basisPoints;
      }),
    effectiveDate: z.iso.date(),
    societyDecisionReference: z.string().trim().min(1).max(200),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.mode === 'late_fee' && value.ratePercent !== null) {
      context.addIssue({
        code: 'custom',
        path: ['ratePercent'],
        message: 'Leave the interest rate empty when late fees are used alone.',
      });
    }
    if (value.mode !== 'late_fee' && value.ratePercent === null) {
      context.addIssue({
        code: 'custom',
        path: ['ratePercent'],
        message: 'Enter the yearly interest rate.',
      });
    }
  });

export const billingInterestSettingsSchema = z
  .object({
    acknowledged_at: timestamp.nullable(),
    can_manage: z.boolean(),
    current: z
      .object({
        id: z.uuid(),
        mode: z.enum(['late_fee', 'interest', 'both']),
        rate_basis_points: z.number().int().positive().max(2400).nullable(),
        effective_on: z.iso.date(),
        society_decision_reference: z.string().nullable(),
      })
      .nullable(),
    history: z.array(
      z
        .object({
          id: z.uuid(),
          mode: z.enum(['late_fee', 'interest', 'both']),
          rate_basis_points: z.number().int().positive().max(2400).nullable(),
          effective_on: z.iso.date(),
          society_decision_reference: z.string().nullable(),
          created_at: timestamp,
          created_by_name: z.string(),
        })
        .strict(),
    ),
  })
  .strict();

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
  maintenance_breakdown: z
    .array(
      z.object({
        bill_line_id: z.uuid(),
        charge_type_id: z.uuid(),
        charge_name: z.string(),
        month_start: z.iso.date(),
        basis: z.enum([
          'equal',
          'area',
          'mixed',
          'custom',
          'percent_of_charge',
        ]),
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
    )
    .default([]),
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

export type ChargeType = z.infer<typeof chargeTypeSchema>;
export type PaymentDetails = z.infer<typeof paymentDetailsSchema>;
export type BillingSettings = Required<z.infer<typeof billingSettingsSchema>>;
export type BillingInterestSettings = z.infer<
  typeof billingInterestSettingsSchema
>;
export type BillingBill = z.infer<typeof billingBillSchema>;
export type BillingBillDetails = z.infer<typeof billingBillDetailsSchema>;
export type BillingLedgerEntry = z.infer<typeof billingLedgerEntrySchema>;
export function calculatePerSqftPaise(
  ratePaise: number,
  areaSqft: string,
  rounding: 'paise' | 'rupee',
): number {
  if (!Number.isSafeInteger(ratePaise) || ratePaise <= 0) {
    throw new RangeError('The per-square-foot rate must be positive paise.');
  }
  const match = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(areaSqft);
  if (!match) throw new RangeError('The unit area must be valid square feet.');
  const areaCents =
    BigInt(match[1] ?? '0') * BigInt(100) +
    BigInt((match[2] ?? '').padEnd(2, '0') || '0');
  if (areaCents <= BigInt(0)) {
    throw new RangeError('The unit area must be positive square feet.');
  }
  const product = BigInt(ratePaise) * areaCents;
  const paise =
    rounding === 'rupee'
      ? ((product + BigInt(5000)) / BigInt(10000)) * BigInt(100)
      : (product + BigInt(50)) / BigInt(100);
  if (paise < BigInt(1) || paise > BigInt(MAX_MONEY_PAISE)) {
    throw new RangeError(
      'The calculated charge is outside the supported paise range.',
    );
  }
  return Number(paise);
}

export const nonnegativeRupeesSchema = z.union([
  z
    .string()
    .trim()
    .max(32)
    .regex(/^0+(?:\.0{1,2})?$/)
    .transform(() => 0),
  rupeesSchema,
]);

export { rupeesFromPaise } from '../../../lib/money';
