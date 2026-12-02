// Define shared validation fields for vendor contracts and registers.
import { z } from 'zod';
import {
  VENDOR_AMOUNT_MAX_PAISE,
  paise,
  requiredText,
  vendorFilePathSchema,
} from './common';

export const amountOrZero = z
  .number()
  .int()
  .min(0)
  .max(VENDOR_AMOUNT_MAX_PAISE);
export const dateOnly = z.iso.date('Enter a valid date.');
export const optionalDate = z
  .union([z.literal(''), z.iso.date('Enter a valid date.'), z.null()])
  .transform((value) => value || null);

export const VENDOR_PAYMENT_FREQUENCIES = [
  'monthly',
  'quarterly',
  'half_yearly',
  'yearly',
  'one_time',
] as const;
export const VENDOR_CONTRACT_STATUSES = [
  'terminated',
  'upcoming',
  'expired',
  'urgent',
  'due_soon',
  'active',
] as const;
export const VENDOR_WORK_ORDER_STATUSES = [
  'issued',
  'in_progress',
  'completed',
  'cancelled',
] as const;

export const contractTerms = {
  scope: requiredText(500, 'Describe what the contract covers.'),
  startDate: dateOnly,
  endDate: dateOnly,
  annualValuePaise: amountOrZero,
  paymentFrequency: z.enum(
    VENDOR_PAYMENT_FREQUENCIES,
    'Choose a payment frequency.',
  ),
  autoRenew: z.boolean(),
  noticeDays: z
    .number()
    .int()
    .min(0, 'Use a notice period of 0 to 365 days.')
    .max(365, 'Use a notice period of 0 to 365 days.')
    .nullable(),
  documentPath: vendorFilePathSchema.nullable(),
  defaultSanctionedDays: z
    .number()
    .int()
    .min(1, 'Use 1 to 31 sanctioned days.')
    .max(31, 'Use 1 to 31 sanctioned days.')
    .nullable(),
  deductionPerDayPaise: paise.nullable(),
};

export function checkContractPeriod(
  value: { startDate: string; endDate: string },
  context: z.RefinementCtx,
) {
  if (value.endDate < value.startDate) {
    context.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'The end date must not precede the start date.',
    });
  }
}
