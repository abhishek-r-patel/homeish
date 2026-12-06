// Validate P40 transfers, fixed deposits, interest and Billing links.
import { z } from 'zod';
import { rupeesSchema } from '@/modules/billing/schemas/validation';
import {
  timestamp,
  text,
  optionalText,
  money,
  optionalPositiveRupees,
  optionalRate,
} from './validation-primitives';

export const expenseTransferInputSchema = z
  .object({
    fromAccountId: z.uuid(),
    toAccountId: z.uuid(),
    transferOn: z.iso.date(),
    amountRupees: rupeesSchema,
    reference: optionalText(120),
    note: optionalText(2000),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine(
    (value) => value.fromAccountId !== value.toAccountId,
    'Choose two different accounts.',
  );
export const expenseTransferReverseInputSchema = z
  .object({
    transferPairId: z.uuid(),
    reverseOn: z.iso.date(),
    reason: text(1000),
    clientRequestId: z.uuid(),
  })
  .strict();

export const expenseFixedDepositInputSchema = z
  .object({
    depositId: z.uuid().nullable(),
    predecessorId: z.uuid().nullable(),
    fundId: z.uuid(),
    accountId: z.uuid().nullable(),
    bankName: text(120),
    reference: optionalText(120),
    principalRupees: optionalPositiveRupees,
    quotedRate: optionalRate,
    depositOn: z.iso.date(),
    maturityOn: z.iso.date(),
    maturityValueRupees: optionalPositiveRupees,
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict()
  .refine((value) => value.maturityOn > value.depositOn, {
    path: ['maturityOn'],
    message: 'Choose a maturity date after the deposit date.',
  })
  .superRefine((value, context) => {
    if ((value.depositId === null) !== (value.expectedUpdatedAt === null))
      context.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Refresh the fixed deposit before editing.',
      });
  });

const expenseFixedDepositSchema = z.object({
  id: z.uuid(),
  fund_id: z.uuid(),
  fund_name: z.string(),
  account_id: z.uuid().nullable(),
  account_name: z.string().nullable(),
  predecessor_id: z.uuid().nullable(),
  bank_name: z.string(),
  reference: z.string().nullable(),
  principal_paise: money.nullable(),
  quoted_rate: z.number().nonnegative().max(100).nullable(),
  deposit_on: z.iso.date(),
  maturity_on: z.iso.date(),
  maturity_value_paise: money.nullable(),
  account_balance_paise: money.nullable(),
  reconciliation_status: z.enum([
    'not_reconciled',
    'principal_unknown',
    'matched',
    'difference',
  ]),
  days_to_maturity: z.number().int(),
  maturity_follow_up: z.boolean(),
  updated_at: timestamp,
});
export const expenseFixedDepositsSchema = z.object({
  can_manage: z.boolean(),
  deposits: z.array(expenseFixedDepositSchema),
});
export type ExpenseFixedDeposit = z.infer<typeof expenseFixedDepositSchema>;

export const expenseFundInterestInputSchema = z
  .object({
    recordId: z.uuid().nullable(),
    fundId: z.uuid(),
    fixedDepositId: z.uuid().nullable(),
    incomeEntryId: z.uuid().nullable(),
    sourceLabel: text(120),
    periodFrom: z.iso.date(),
    periodTo: z.iso.date(),
    grossInterestRupees: optionalPositiveRupees,
    taxWithheldRupees: optionalPositiveRupees,
    actualCreditRupees: optionalPositiveRupees,
    averageBalanceRupees: optionalPositiveRupees,
    note: optionalText(2000),
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict()
  .refine((value) => value.periodTo > value.periodFrom, {
    path: ['periodTo'],
    message: 'Choose an end date after the start date.',
  })
  .refine(
    (value) =>
      value.grossInterestRupees === null ||
      value.taxWithheldRupees === null ||
      value.taxWithheldRupees <= value.grossInterestRupees,
    {
      path: ['taxWithheldRupees'],
      message: 'Tax withheld cannot exceed gross interest.',
    },
  )
  .superRefine((value, context) => {
    if ((value.recordId === null) !== (value.expectedUpdatedAt === null))
      context.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Refresh the interest record before editing.',
      });
  });

const expenseFundInterestSchema = z.object({
  id: z.uuid(),
  fund_id: z.uuid(),
  fund_name: z.string(),
  fixed_deposit_id: z.uuid().nullable(),
  income_entry_id: z.uuid().nullable(),
  source_label: z.string(),
  period_from: z.iso.date(),
  period_to: z.iso.date(),
  gross_interest_paise: money.nullable(),
  tax_withheld_paise: money.nullable(),
  net_interest_paise: money.nullable(),
  actual_credit_paise: money.nullable(),
  average_balance_paise: money.nullable(),
  accounts_income_paise: money.nullable(),
  credit_difference_paise: money.nullable(),
  whole_months: z.number().int().nonnegative(),
  annualised_yield_percent: z.number().nonnegative().nullable(),
  note: z.string().nullable(),
  updated_at: timestamp,
});
export const expenseFundInterestRecordsSchema = z.object({
  can_manage: z.boolean(),
  interest_entries: z.array(
    z.object({
      entry_id: z.uuid(),
      voucher_no: z.string(),
      entry_date: z.iso.date(),
      counterparty: z.string(),
      amount_paise: money.positive(),
    }),
  ),
  records: z.array(expenseFundInterestSchema),
});
export type ExpenseFundInterestRecord = z.infer<
  typeof expenseFundInterestSchema
>;

const expenseFundBillingAllocationSchema = z.object({
  fund_id: z.uuid().nullable(),
  fund_name: z.string().nullable(),
  amount_paise: money.positive(),
});
export const expenseFundBillingMappingsSchema = z.array(
  z.object({
    charge_type_id: z.uuid(),
    charge_name: z.string(),
    fund_id: z.uuid().nullable(),
    updated_at: timestamp.nullable(),
  }),
);
export const expenseBillingCollectionSuggestionsSchema = z.array(
  z.object({
    entry_id: z.uuid(),
    allocations: z.array(expenseFundBillingAllocationSchema),
  }),
);
export type ExpenseBillingCollectionSuggestion = z.infer<
  (typeof expenseBillingCollectionSuggestionsSchema)['element']
>;
export type ExpenseFundBillingMapping = z.infer<
  (typeof expenseFundBillingMappingsSchema)['element']
>;
