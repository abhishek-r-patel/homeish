// Validate P16 Accounts settings, accounts, categories and book mutations.
import { z } from 'zod';
import {
  nonnegativeRupeesSchema,
  rupeesSchema,
} from '@/modules/billing/schemas/validation';
import {
  monthSchema,
  signedRupeesSchema,
  timestamp,
  text,
  optionalText,
} from './validation-primitives';

export const DEFAULT_EXPENSE_APPROVAL_THRESHOLD_PAISE = 5_000_000;
export const DEFAULT_EXPENSE_SETTINGS = {
  approval_threshold_paise: DEFAULT_EXPENSE_APPROVAL_THRESHOLD_PAISE,
  billing_income_account_id: null,
  budget_forecast_method: 'budget',
  budget_watch_percent: 90,
  budget_resident_summary: true,
};
export const expenseSettingsSchema = z
  .object({
    approval_threshold_paise: z
      .number()
      .int()
      .min(0)
      .max(999_999_999_999_999)
      .optional(),
    billing_income_account_id: z.uuid().nullable().optional(),
    budget_forecast_method: z
      .enum(['budget', 'average_3_months', 'none'])
      .optional(),
    budget_watch_percent: z.number().int().min(50).max(100).optional(),
    budget_resident_summary: z.boolean().optional(),
  })
  .strict();

export const EXPENSE_PAYMENT_MODES = ['cash', 'bank', 'upi', 'cheque'] as const;
export const EXPENSE_INCOME_KINDS = ['donation', 'interest', 'other'] as const;
export const EXPENSE_STATUSES = [
  'pending_approval',
  'posted',
  'rejected',
] as const;

export const expenseSettingsInputSchema = z
  .object({
    thresholdRupees: nonnegativeRupeesSchema,
    billingIncomeAccountId: z.uuid().nullable(),
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict();
export const expenseAccountInputSchema = z
  .object({
    accountId: z.uuid().nullable(),
    name: text(120),
    accountType: z.enum(['cash', 'bank', 'deposit']),
    openingBalanceRupees: signedRupeesSchema,
    openingOn: z.iso.date(),
    active: z.boolean(),
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.accountId === null) !== (value.expectedUpdatedAt === null))
      context.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Refresh the account before editing.',
      });
  });
export const expenseCategoryInputSchema = z
  .object({
    categoryId: z.uuid().nullable(),
    name: text(120),
    active: z.boolean(),
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.categoryId === null) !== (value.expectedUpdatedAt === null))
      context.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Refresh the category before editing.',
      });
  });
export const expenseRecordInputSchema = z
  .object({
    accountId: z.uuid(),
    categoryId: z.uuid(),
    spentOn: z.iso.date(),
    payee: text(120),
    amountRupees: rupeesSchema,
    paymentMode: z.enum(EXPENSE_PAYMENT_MODES),
    reference: optionalText(120),
    description: optionalText(2000),
    receiptPath: text(500).nullable(),
    clientRequestId: z.uuid(),
  })
  .strict();
export const expenseDecisionInputSchema = z
  .object({
    expenseId: z.uuid(),
    approve: z.boolean(),
    note: optionalText(1000),
  })
  .strict()
  .refine((value) => value.approve || value.note !== null, {
    path: ['note'],
    message: 'Give a reason for rejecting the expense.',
  });
export const expenseIncomeInputSchema = z
  .object({
    accountId: z.uuid(),
    receivedOn: z.iso.date(),
    incomeKind: z.enum(EXPENSE_INCOME_KINDS),
    payer: text(120),
    amountRupees: rupeesSchema,
    reference: optionalText(120),
    description: optionalText(2000),
    clientRequestId: z.uuid(),
  })
  .strict();
export const expenseReverseInputSchema = z
  .object({
    entryId: z.uuid(),
    reverseOn: z.iso.date(),
    reason: text(1000),
    clientRequestId: z.uuid(),
  })
  .strict();
export const expenseMonthCloseInputSchema = z
  .object({
    month: monthSchema,
    explanation: z.string().trim().max(1000).default(''),
    clientRequestId: z.uuid(),
  })
  .strict();
export const expenseMonthReopenInputSchema = z
  .object({ month: monthSchema, reason: text(1000) })
  .strict();
