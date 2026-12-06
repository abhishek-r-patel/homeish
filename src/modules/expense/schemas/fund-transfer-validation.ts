// Validate P40 fund transfers, corpus records and receipt links.
import { z } from 'zod';
import {
  nonnegativeRupeesSchema,
  rupeesSchema,
} from '@/modules/billing/schemas/validation';
import { timestamp, text, optionalText, money } from './validation-primitives';

export const expenseFundTransferRuleInputSchema = z
  .object({
    ruleId: z.uuid().nullable(),
    fromFundId: z.uuid(),
    toFundId: z.uuid(),
    active: z.boolean(),
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict()
  .refine((value) => value.fromFundId !== value.toFundId, {
    path: ['toFundId'],
    message: 'Choose two different funds.',
  })
  .superRefine((value, context) => {
    if ((value.ruleId === null) !== (value.expectedUpdatedAt === null))
      context.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Refresh the transfer rule before editing.',
      });
  });
export const expenseFundTransferInputSchema = z
  .object({
    fromFundId: z.uuid(),
    toFundId: z.uuid(),
    transferOn: z.iso.date(),
    amountRupees: rupeesSchema,
    reason: text(1000),
    decisionReference: text(120),
    clientRequestId: z.uuid(),
  })
  .strict()
  .refine((value) => value.fromFundId !== value.toFundId, {
    path: ['toFundId'],
    message: 'Choose two different funds.',
  });
export const expenseFundTransferReverseInputSchema = z
  .object({
    transferId: z.uuid(),
    reverseOn: z.iso.date(),
    reason: text(1000),
    clientRequestId: z.uuid(),
  })
  .strict();
const expenseFundTransferRuleSchema = z.object({
  id: z.uuid(),
  from_fund_id: z.uuid(),
  from_fund_name: z.string(),
  to_fund_id: z.uuid(),
  to_fund_name: z.string(),
  active: z.boolean(),
  updated_at: timestamp,
});
const expenseFundTransferSchema = z.object({
  id: z.uuid(),
  from_fund_id: z.uuid(),
  from_fund_name: z.string(),
  to_fund_id: z.uuid(),
  to_fund_name: z.string(),
  transfer_on: z.iso.date(),
  amount_paise: money.positive(),
  reason: z.string(),
  decision_reference: z.string(),
  reverses_transfer_id: z.uuid().nullable(),
});
export const expenseFundTransfersSchema = z.object({
  can_manage: z.boolean(),
  rules: z.array(expenseFundTransferRuleSchema),
  transfers: z.array(expenseFundTransferSchema),
});
export type ExpenseFundTransferRule = z.infer<
  typeof expenseFundTransferRuleSchema
>;
export type ExpenseFundTransfer = z.infer<typeof expenseFundTransferSchema>;

export const expenseFundCorpusInputSchema = z
  .object({
    recordId: z.uuid().nullable(),
    unitId: z.uuid(),
    fundId: z.uuid(),
    eventDescription: text(1000),
    eventOn: z.iso.date(),
    reportedAmountRupees: rupeesSchema,
    concessionRupees: nonnegativeRupeesSchema,
    concessionReason: optionalText(1000).nullable(),
    decisionReference: text(120),
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict()
  .refine(
    (value) =>
      value.concessionRupees <= value.reportedAmountRupees &&
      (value.concessionRupees === 0
        ? value.concessionReason === null
        : value.concessionReason !== null),
    {
      path: ['concessionRupees'],
      message:
        'Keep the concession within the reported amount and give a reason when it is used.',
    },
  )
  .superRefine((value, context) => {
    if ((value.recordId === null) !== (value.expectedUpdatedAt === null))
      context.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Refresh the corpus record before editing.',
      });
  });
export const expenseFundReceiptLinkInputSchema = z
  .object({
    corpusRecordId: z.uuid(),
    entryId: z.uuid(),
    amountRupees: rupeesSchema,
    clientRequestId: z.uuid(),
  })
  .strict();
const expenseCorpusRecordSchema = z.object({
  id: z.uuid(),
  unit_id: z.uuid(),
  unit_label_snapshot: z.string(),
  fund_id: z.uuid(),
  fund_name: z.string(),
  event_description: z.string(),
  event_on: z.iso.date(),
  reported_amount_paise: money.positive(),
  concession_paise: money.nonnegative(),
  concession_reason: z.string().nullable(),
  decision_reference: z.string(),
  linked_receipts_paise: money.nonnegative(),
  remaining_paise: money,
  updated_at: timestamp,
});
export const expenseFundCorpusSchema = z.object({
  can_manage: z.boolean(),
  units: z.array(z.object({ id: z.uuid(), label: z.string() })),
  records: z.array(expenseCorpusRecordSchema),
  eligible_receipts: z.array(
    z.object({
      entry_id: z.uuid(),
      fund_id: z.uuid(),
      voucher_no: z.string(),
      entry_date: z.iso.date(),
      counterparty: z.string(),
      amount_paise: money.positive(),
    }),
  ),
});
export type ExpenseFundCorpusRecord = z.infer<typeof expenseCorpusRecordSchema>;
