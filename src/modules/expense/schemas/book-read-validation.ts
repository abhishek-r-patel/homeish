// Validate P16 Accounts workspace, entry and report read models.
import { z } from 'zod';
import { timestamp, money } from './validation-primitives';
import {
  EXPENSE_INCOME_KINDS,
  EXPENSE_PAYMENT_MODES,
  EXPENSE_STATUSES,
} from './account-validation';

export const expenseRangeSchema = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .strict()
  .refine(
    ({ from, to }) =>
      from <= to &&
      (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
        86_400_000 <=
        731,
    'Choose a range of up to two years.',
  );

const accountSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  account_type: z.enum(['cash', 'bank', 'deposit']),
  opening_balance_paise: money,
  opening_on: z.iso.date(),
  active: z.boolean(),
  updated_at: timestamp,
  balance_paise: money,
  has_entries: z.boolean(),
});
const categorySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  active: z.boolean(),
  detail_group: z.string().nullable(),
  cost_nature: z.enum(['fixed', 'variable', 'periodic']).nullable(),
  owner_user_id: z.uuid().nullable(),
  owner_name: z.string().nullable(),
  owner_is_current: z.boolean().nullable(),
  detail_description: z.string().nullable(),
  detail_version: z.number().int().positive(),
  detail_revisions: z.array(
    z.object({
      revision_number: z.number().int().positive(),
      created_at: timestamp,
      created_by_name: z.string(),
    }),
  ),
  updated_at: timestamp,
});
export const expenseWorkspaceSchema = z.object({
  today: z.iso.date(),
  actor_id: z.uuid(),
  can_manage: z.boolean(),
  can_approve: z.boolean(),
  billing_enabled: z.boolean(),
  vendor_enabled: z.boolean(),
  settings: z.object({
    approval_threshold_paise: money.nonnegative(),
    billing_income_account_id: z.uuid().nullable(),
    updated_at: timestamp.nullable(),
  }),
  accounts: z.array(accountSchema),
  categories: z.array(categorySchema),
  group_suggestions: z.array(z.string()),
  staff: z.array(z.object({ user_id: z.uuid(), full_name: z.string() })),
  closed_months: z.array(z.iso.date()),
});
export const expenseRowSchema = z.object({
  id: z.uuid(),
  spent_on: z.iso.date(),
  payee: z.string(),
  amount_paise: money.positive(),
  payment_mode: z.enum(EXPENSE_PAYMENT_MODES),
  reference: z.string().nullable(),
  description: z.string().nullable(),
  receipt_path: z.string().nullable(),
  status: z.enum(EXPENSE_STATUSES),
  approval_required: z.boolean(),
  decision_note: z.string().nullable(),
  decided_at: timestamp.nullable(),
  account_name: z.string(),
  category_name: z.string(),
  recorded_by: z.uuid(),
  recorded_by_name: z.string(),
  decided_by_name: z.string().nullable(),
  created_at: timestamp,
});
export const expensePageSchema = z.object({
  total: z.number().int().nonnegative(),
  rows: z.array(expenseRowSchema),
});
export const expenseEntrySchema = z.object({
  id: z.uuid(),
  entry_date: z.iso.date(),
  direction: z.enum(['in', 'out']),
  amount_paise: money.positive(),
  source: z.enum([
    'expense',
    'income',
    'billing_payment',
    'reversal',
    'transfer',
    'amenity_deposit',
  ]),
  transfer_pair_id: z.uuid().nullable(),
  transfer_account_name: z.string().nullable(),
  account_id: z.uuid(),
  account_name: z.string(),
  category_name: z.string().nullable(),
  income_kind: z.enum(EXPENSE_INCOME_KINDS).nullable(),
  counterparty: z.string(),
  reference: z.string().nullable(),
  description: z.string().nullable(),
  expense_id: z.uuid().nullable(),
  receipt_path: z.string().nullable(),
  reverses_entry_id: z.uuid().nullable(),
  reversed_by_entry_id: z.uuid().nullable(),
  month_closed: z.boolean(),
  voucher_no: z.string(),
  running_balance_paise: money.nullable(),
});
export const expenseEntriesPageSchema = z.object({
  total: z.number().int().nonnegative(),
  rows: z.array(expenseEntrySchema),
});
export const expenseReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  income_paise: money,
  expense_paise: money,
  months: z.array(
    z.object({
      month: z.iso.date(),
      income_paise: money,
      expense_paise: money,
      net_paise: money,
      cumulative_net_paise: money,
    }),
  ),
  categories: z.array(z.object({ category: z.string(), expense_paise: money })),
  income_sources: z.array(
    z.object({
      source: z.enum(['billing', ...EXPENSE_INCOME_KINDS]),
      income_paise: money,
    }),
  ),
  balances: z.array(
    z.object({
      account: z.string(),
      account_type: z.enum(['cash', 'bank', 'deposit']),
      active: z.boolean(),
      balance_paise: money,
    }),
  ),
  billing_enabled: z.boolean(),
  outstanding_dues_paise: money.nullable(),
});
export const expenseRecordResultSchema = z.object({
  id: z.uuid(),
  status: z.enum(EXPENSE_STATUSES),
});

export function expenseFinancialYearStart(today: string): string {
  const [year, month] = today.split('-').map(Number);
  return `${month >= 4 ? year : year - 1}-04-01`;
}
export function expenseRangeOrDefault(
  query: { from?: string; to?: string },
  today: string,
): { from: string; to: string } {
  const parsed = expenseRangeSchema.safeParse({
    from: query.from,
    to: query.to,
  });
  return parsed.success
    ? parsed.data
    : { from: expenseFinancialYearStart(today), to: today };
}
export type ExpenseWorkspace = z.infer<typeof expenseWorkspaceSchema>;
export type ExpenseAccount = z.infer<typeof accountSchema>;
export type ExpenseCategory = z.infer<typeof categorySchema>;
export type ExpenseRow = z.infer<typeof expenseRowSchema>;
export type ExpenseEntry = z.infer<typeof expenseEntrySchema>;
export type ExpenseReport = z.infer<typeof expenseReportSchema>;
