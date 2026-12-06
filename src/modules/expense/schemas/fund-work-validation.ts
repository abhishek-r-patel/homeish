// Validate P40 sanctioned work, fund reports and reconciliation.
import { z } from 'zod';
import {
  nonnegativeRupeesSchema,
  rupeesSchema,
} from '@/modules/billing/schemas/validation';
import {
  timestamp,
  text,
  optionalText,
  money,
  signedRupeesSchema,
} from './validation-primitives';

export const expenseFundWorkInputSchema = z
  .object({
    workId: z.uuid().nullable(),
    fundId: z.uuid(),
    title: text(200),
    sanctionedAmountRupees: rupeesSchema,
    sanctionedOn: z.iso.date(),
    validUntil: z.iso.date().nullable(),
    meetingResolutionId: z.uuid().nullable(),
    externalReference: optionalText(120),
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict()
  .refine(
    (value) =>
      (value.meetingResolutionId === null) !==
      (value.externalReference === null),
    {
      path: ['externalReference'],
      message: 'Choose either a Homeish resolution or an external reference.',
    },
  )
  .refine(
    (value) =>
      value.validUntil === null || value.validUntil >= value.sanctionedOn,
    {
      path: ['validUntil'],
      message: 'Choose a validity date on or after the sanction date.',
    },
  )
  .superRefine((value, context) => {
    if ((value.workId === null) !== (value.expectedUpdatedAt === null))
      context.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Refresh the sanctioned work before editing.',
      });
  });
export const expenseFundWorkLinkInputSchema = z
  .object({
    workId: z.uuid(),
    entryId: z.uuid(),
    amountRupees: rupeesSchema,
    clientRequestId: z.uuid(),
  })
  .strict();
const expenseFundWorkSchema = z.object({
  id: z.uuid(),
  fund_id: z.uuid(),
  fund_name: z.string(),
  title: z.string(),
  sanctioned_amount_paise: money.positive(),
  sanctioned_on: z.iso.date(),
  valid_until: z.iso.date().nullable(),
  meeting_resolution_id: z.uuid().nullable(),
  resolution_title_snapshot: z.string().nullable(),
  external_reference: z.string().nullable(),
  authority_status: z.enum([
    'external',
    'meeting_unavailable',
    'resolution_removed',
    'changed',
    'current',
  ]),
  utilized_paise: money.nonnegative(),
  expired: z.boolean(),
  overrun: z.boolean(),
  updated_at: timestamp,
});
export const expenseFundWorksSchema = z.object({
  can_manage: z.boolean(),
  resolutions: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      version: z.number().int().positive(),
      outcome: z.literal('passed'),
    }),
  ),
  works: z.array(expenseFundWorkSchema),
  eligible_expenses: z.array(
    z.object({
      entry_id: z.uuid(),
      fund_id: z.uuid(),
      voucher_no: z.string(),
      entry_date: z.iso.date(),
      payee: z.string(),
      amount_paise: money.nonnegative(),
    }),
  ),
});
export type ExpenseFundWork = z.infer<typeof expenseFundWorkSchema>;

export const expenseFundReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  accounts_total_paise: money,
  named_funds_total_paise: money,
  unallocated_paise: money,
  funds: z.array(
    z.object({
      fund_id: z.uuid(),
      fund_name: z.string(),
      balance_paise: money,
      months: z.array(
        z.object({
          month: z.iso.date(),
          entry_in_paise: money.nonnegative(),
          entry_out_paise: money.nonnegative(),
          transfer_in_paise: money.nonnegative(),
          transfer_out_paise: money.nonnegative(),
          net_paise: money,
        }),
      ),
    }),
  ),
  unreconciled_deposits: z.array(
    z.object({
      deposit_id: z.uuid(),
      bank_name: z.string(),
      fund_name: z.string(),
      account_balance_paise: money.nullable(),
      principal_paise: money.nullable(),
    }),
  ),
  missing_data: z.boolean(),
});
export type ExpenseFundReport = z.infer<typeof expenseFundReportSchema>;

export const expenseFundTargetInputSchema = z
  .object({
    fundId: z.uuid(),
    targetRupees: nonnegativeRupeesSchema.nullable(),
    targetDate: z.iso.date().nullable(),
    expectedUpdatedAt: timestamp,
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (value) => value.targetDate === null || value.targetRupees !== null,
    'Set a target amount before setting a target date.',
  );

export const expenseStatementBalanceInputSchema = z
  .object({
    accountId: z.uuid(),
    month: z.iso
      .date()
      .refine(
        (value) => value.endsWith('-01'),
        'Choose the first day of a month.',
      ),
    closingRupees: signedRupeesSchema,
    note: optionalText(500),
    reason: optionalText(500),
    expectedUpdatedAt: timestamp.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.expectedUpdatedAt !== null &&
      (value.reason === null || value.reason.length < 5)
    )
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'Give a reason for changing this statement balance.',
      });
  });

export const expenseFundReconciliationInputSchema = z
  .object({ month: z.iso.date() })
  .strict()
  .refine(
    ({ month }) => month.endsWith('-01'),
    'Choose the first day of a month.',
  );

const expenseFundReconciliationAccountSchema = z.object({
  account_id: z.uuid(),
  account_name: z.string(),
  account_type: z.literal('bank'),
  status: z.enum(['reconciled', 'needs_review']),
  reasons: z.array(
    z.enum([
      'month_not_closed',
      'opening_needs_review',
      'pending_suggested_splits',
      'fixed_deposits_need_review',
    ]),
  ),
  book_balance_paise: money,
  statement_closing_paise: money.nullable(),
  difference_paise: money.nullable(),
  note: z.string().nullable(),
  updated_at: timestamp.nullable(),
});

export const expenseFundReconciliationSchema = z.object({
  month: z.iso.date(),
  month_end: z.iso.date(),
  status: z.enum(['reconciled', 'needs_review']),
  reasons: z.array(
    z.enum([
      'month_not_closed',
      'opening_needs_review',
      'pending_suggested_splits',
      'fixed_deposits_need_review',
    ]),
  ),
  pending_suggested_splits: z.number().int().nonnegative(),
  accounts: z.array(expenseFundReconciliationAccountSchema),
  funds: z.array(
    z.object({
      fund_id: z.uuid(),
      fund_name: z.string(),
      active: z.boolean(),
      balance_paise: money,
      target_paise: money.nullable(),
      target_date: z.iso.date().nullable(),
      target_progress_bp: z.number().nullable(),
      target_gap_paise: money.nullable(),
      estimated_monthly_paise: money.nullable(),
      target_status: z
        .enum([
          'negative_balance',
          'below_target',
          'target_met',
          'behind_schedule',
        ])
        .nullable(),
      target_updated_at: timestamp,
    }),
  ),
});
export type ExpenseFundReconciliation = z.infer<
  typeof expenseFundReconciliationSchema
>;
