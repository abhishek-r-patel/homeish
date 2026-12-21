// Validate P78C close checks, reasoned reviews and resident releases.
import { z } from 'zod';
import { monthSchema, money, text, timestamp } from './validation-primitives';

const nullableMoney = money.nullable();
const closeExceptionSchema = z.object({
  code: z.string().min(1).max(80),
  label: z.string(),
  account_id: z.uuid().optional(),
  amount_paise: money.optional(),
  count: z.number().int().nonnegative().optional(),
});
export const expenseCloseChecksSchema = z.object({
  month: z.iso.date(),
  month_end: z.iso.date(),
  month_closed: z.boolean(),
  accounts: z.array(
    z.object({
      account_id: z.uuid(),
      account: z.string(),
      account_type: z.enum(['cash', 'bank', 'deposit']),
      book_balance_paise: money,
      bank_balance_paise: nullableMoney,
      difference_paise: nullableMoney,
      availability: z.enum(['available', 'unavailable']),
    }),
  ),
  opening_checks: z.array(
    z.object({
      account_id: z.uuid(),
      account: z.string(),
      previous_closing_paise: nullableMoney,
      current_opening_paise: nullableMoney,
      difference_paise: nullableMoney,
    }),
  ),
  cash: z.object({
    availability: z.enum(['available', 'unavailable']),
    latest_difference_paise: nullableMoney,
  }),
  advances: z.object({
    availability: z.enum(['available', 'unavailable', 'disabled']),
    amount_paise: nullableMoney,
  }),
  held_deposits: z.object({
    availability: z.enum(['available', 'unavailable', 'disabled']),
    amount_paise: nullableMoney,
  }),
  funds: z.object({
    availability: z.enum(['available', 'disabled']),
    exception_count: z.number().int().nonnegative().nullable(),
  }),
  unpaid_suppliers: z.object({
    availability: z.enum(['available', 'disabled']),
    amount_paise: nullableMoney,
  }),
  exceptions: z.array(closeExceptionSchema),
});

export const expenseCloseReviewSchema = z.object({
  id: z.uuid(),
  review_kind: z.enum(['month', 'year']),
  period_start: z.iso.date(),
  period_end: z.iso.date(),
  financial_year_start: z.iso.date().nullable(),
  revision: z.number().int().positive(),
  status: z.enum(['reviewed', 'reviewed_with_exceptions']),
  checks: z.record(z.string(), z.unknown()),
  exceptions: z.array(closeExceptionSchema),
  explanations: z.record(z.string(), z.string()),
  frozen_inputs: z.record(z.string(), z.unknown()),
  reviewed_at: timestamp,
  reviewed_by: z.string(),
  invalidated_at: timestamp.nullable(),
  invalidation_reason: z.string().nullable(),
});
export const expenseCloseReviewsSchema = z.array(expenseCloseReviewSchema);

export const expenseMonthReviewInputSchema = z
  .object({
    month: monthSchema,
    explanation: z.string().trim().max(1000).default(''),
    clientRequestId: z.uuid(),
  })
  .strict();
export const expenseYearReviewInputSchema = z
  .object({
    financialYearStart: z.iso
      .date()
      .refine((value) => value.endsWith('-04-01')),
    explanation: z.string().trim().max(1000).default(''),
    clientRequestId: z.uuid(),
  })
  .strict();
export const expenseReviewPublishInputSchema = z
  .object({
    reviewId: z.uuid(),
    reviewRevision: z.number().int().positive(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const expenseReviewWithdrawInputSchema = z
  .object({
    releaseId: z.uuid(),
    reason: text(1000),
  })
  .strict();

export const expenseReviewReleaseSchema = z.object({
  id: z.uuid(),
  review_id: z.uuid(),
  review_revision: z.number().int().positive(),
  financial_year_start: z.iso.date(),
  receipts_paise: money.nonnegative(),
  spending_paise: money.nonnegative(),
  net_movement_paise: money,
  published_at: timestamp,
  withdrawn_at: timestamp.nullable(),
  withdrawal_reason: z.string().nullable(),
});
export const expenseReviewReleasesSchema = z.array(expenseReviewReleaseSchema);
export const expenseResidentReviewSchema = z.object({
  shared: z.boolean(),
  financial_year: z.number().int(),
  review_revision: z.number().int().positive().optional(),
  published_at: timestamp.optional(),
  receipts_paise: money.nonnegative().optional(),
  spending_paise: money.nonnegative().optional(),
  net_movement_paise: money.optional(),
});

export type ExpenseCloseChecks = z.infer<typeof expenseCloseChecksSchema>;
export type ExpenseCloseReview = z.infer<typeof expenseCloseReviewSchema>;
