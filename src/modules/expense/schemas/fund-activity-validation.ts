// Validate P40 fund activity, workspaces and allocation results.
import { z } from 'zod';
import { money, timestamp } from './validation-primitives';
import { EXPENSE_INCOME_KINDS } from './account-validation';

const expenseFundSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  active: z.boolean(),
  updated_at: timestamp,
});
const expenseFundAllocationSchema = z.object({
  fund_id: z.uuid().nullable(),
  fund_name: z.string().nullable(),
  amount_paise: money.positive(),
});
const expenseFundActivityEntrySchema = z.object({
  entry_id: z.uuid(),
  entry_date: z.iso.date(),
  direction: z.enum(['in', 'out']),
  amount_paise: money.positive(),
  counterparty: z.string(),
  source: z.enum(['expense', 'income', 'billing_payment', 'reversal']),
  category_name: z.string().nullable(),
  income_kind: z.enum(EXPENSE_INCOME_KINDS).nullable(),
  voucher_no: z.string(),
  month_closed: z.boolean(),
  allocations: z.array(expenseFundAllocationSchema),
  suggested_fund_id: z.uuid().nullable(),
});
export const expenseFundsActivitySchema = z.object({
  balances: z.array(
    z.object({
      fund_id: z.uuid(),
      fund_name: z.string(),
      opening_paise: money.nonnegative(),
      balance_paise: money,
    }),
  ),
  unallocated_paise: money.nullable(),
  mappings: z.object({
    expense_categories: z.array(
      z.object({
        category_id: z.uuid(),
        category_name: z.string(),
        fund_id: z.uuid().nullable(),
        updated_at: timestamp.nullable(),
      }),
    ),
    income_kinds: z.array(
      z.object({
        income_kind: z.enum(EXPENSE_INCOME_KINDS),
        fund_id: z.uuid().nullable(),
        updated_at: timestamp.nullable(),
      }),
    ),
  }),
  entries_total: z.number().int().nonnegative(),
  entries: z.array(expenseFundActivityEntrySchema),
});
export const expenseFundAllocationResultSchema = z.object({
  confirmed_count: z.number().int().nonnegative(),
  skipped: z.array(
    z.object({
      entry_id: z.uuid(),
      voucher: z.string().nullable(),
      reason: z.literal('month_closed'),
    }),
  ),
});
export const expenseFundsWorkspaceSchema = z.object({
  today: z.iso.date(),
  can_manage: z.boolean(),
  funds: z.array(expenseFundSchema),
  eligible_cutovers: z.array(z.iso.date()),
  opening: z
    .object({
      id: z.uuid(),
      cutover_on: z.iso.date(),
      accounts_total_paise: money,
      allocated_total_paise: money.nonnegative(),
      unallocated_paise: money.nonnegative(),
      warning_acknowledged_text: z.string(),
      activated_at: timestamp,
      activated_by_name: z.string().nullable(),
      review_required: z.boolean(),
      review_reasons: z.array(
        z.enum([
          'previous_month_reopened',
          'accounts_total_changed',
          'backdated_entry_added',
          'opening_account_changed',
        ]),
      ),
      current_accounts_total_paise: money,
      reviewed_at: timestamp,
      allocations: z.array(
        z.object({
          fund_id: z.uuid(),
          fund_name: z.string(),
          amount_paise: money.nonnegative(),
        }),
      ),
    })
    .nullable(),
  preview: z
    .object({
      cutover_on: z.iso.date(),
      as_of: z.iso.date(),
      accounts_total_paise: money,
      previous_month_closed: z.boolean(),
    })
    .nullable(),
});

export type ExpenseFund = z.infer<typeof expenseFundSchema>;
export type ExpenseFundsWorkspace = z.infer<typeof expenseFundsWorkspaceSchema>;
export type ExpenseFundActivityEntry = z.infer<
  typeof expenseFundActivityEntrySchema
>;
export type ExpenseFundsActivity = z.infer<typeof expenseFundsActivitySchema>;
