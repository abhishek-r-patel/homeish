// Validate P40 fund setup, mapping and allocation corrections.
import { z } from 'zod';
import {
  nonnegativeRupeesSchema,
  rupeesSchema,
} from '@/modules/billing/schemas/validation';
import { monthSchema, timestamp, text } from './validation-primitives';
import { EXPENSE_INCOME_KINDS } from './account-validation';

export const EXPENSE_FUND_WARNING =
  'Fund tracking allocates the existing Accounts total for reference. It does not move cash, create a bill or prove financial, legal or statutory authority.';

export const expenseFundInputSchema = z
  .object({
    fundId: z.uuid().nullable(),
    name: text(120),
    active: z.boolean(),
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    if ((value.fundId === null) !== (value.expectedUpdatedAt === null))
      context.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'Refresh the fund before editing.',
      });
  });
export const expenseFundActivationInputSchema = z
  .object({
    cutoverOn: monthSchema,
    allocations: z
      .array(
        z
          .object({
            fundId: z.uuid(),
            amountRupees: nonnegativeRupeesSchema,
          })
          .strict(),
      )
      .min(1)
      .max(200),
    acknowledged: z.boolean().refine(Boolean, {
      message: 'Acknowledge the fund-tracking warning.',
    }),
    clientRequestId: z.uuid(),
  })
  .strict();
export const expenseFundCutoverQuerySchema = monthSchema.nullish();
export const expenseFundMappingInputSchema = z
  .object({
    sourceKind: z.enum(['expense_category', 'income_kind', 'billing_charge']),
    sourceId: z.uuid().nullable(),
    incomeKind: z.enum(EXPENSE_INCOME_KINDS).nullable(),
    fundId: z.uuid().nullable(),
    expectedUpdatedAt: timestamp.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      (value.sourceKind === 'expense_category' &&
        (value.sourceId === null || value.incomeKind !== null)) ||
      (value.sourceKind === 'income_kind' &&
        (value.sourceId !== null || value.incomeKind === null)) ||
      (value.sourceKind === 'billing_charge' &&
        (value.sourceId === null || value.incomeKind !== null))
    )
      context.addIssue({
        code: 'custom',
        path: ['sourceKind'],
        message: 'Choose a valid fund suggestion source.',
      });
  });
export const expenseFundAllocationInputSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            entryId: z.uuid(),
            allocations: z
              .array(
                z
                  .object({
                    fundId: z.uuid().nullable(),
                    amountRupees: rupeesSchema,
                  })
                  .strict(),
              )
              .min(1)
              .max(200),
          })
          .strict(),
      )
      .min(1)
      .max(200),
    clientRequestId: z.uuid(),
  })
  .strict();
export const expenseFundOpeningCorrectionInputSchema = z
  .object({
    allocations: z
      .array(
        z
          .object({
            fundId: z.uuid(),
            amountRupees: nonnegativeRupeesSchema,
          })
          .strict(),
      )
      .min(1)
      .max(200),
    reason: text(1000),
    clientRequestId: z.uuid(),
  })
  .strict();
export const expenseFundAllocationCorrectionInputSchema = z
  .object({
    entryId: z.uuid(),
    allocations: z
      .array(
        z
          .object({
            fundId: z.uuid().nullable(),
            amountRupees: rupeesSchema,
          })
          .strict(),
      )
      .min(1)
      .max(200),
    reason: text(1000),
    clientRequestId: z.uuid(),
  })
  .strict();
