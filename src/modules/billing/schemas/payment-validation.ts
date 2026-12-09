// Validate resident and admin payment, fine and waiver inputs.

import { z } from 'zod';
import { MAX_MONEY_PAISE, rupeesSchema } from './validation';

const timestamp = z.iso.datetime({ offset: true });
const moneyPaiseSchema = z.number().int().positive().max(MAX_MONEY_PAISE);
export const billingPaymentSubmitInputSchema = z
  .object({
    unitId: z.uuid(),
    amountRupees: z.string().trim().max(32),
    reference: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{6,30}$/, 'Enter 6 to 30 letters or numbers.'),
    paidOn: z.iso.date(),
    proofPath: z.string().max(500).nullable(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .transform((input, context) => {
    const amount = rupeesSchema.safeParse(input.amountRupees);
    if (!amount.success) {
      context.addIssue({
        code: 'custom',
        path: ['amountRupees'],
        message: amount.error.issues[0]?.message ?? 'Enter a valid amount.',
      });
      return z.NEVER;
    }
    return {
      unit_id: input.unitId,
      amount_paise: amount.data,
      reference: input.reference,
      paid_on: input.paidOn,
      proof_path: input.proofPath,
      client_request_id: input.clientRequestId,
    };
  });

export const billingPaymentRecordInputSchema = z
  .object({
    unitId: z.uuid(),
    amountRupees: z.string().trim().max(32),
    mode: z.enum(['upi', 'cash', 'cheque', 'bank_transfer']),
    reference: z.string().trim().max(30),
    paidOn: z.iso.date(),
    clientRequestId: z.uuid(),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.mode === 'cash' && input.reference !== '') {
      context.addIssue({
        code: 'custom',
        path: ['reference'],
        message: 'Cash payments do not use a reference number.',
      });
    } else if (
      input.mode !== 'cash' &&
      !/^[A-Za-z0-9]{6,30}$/.test(input.reference)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['reference'],
        message: 'Enter 6 to 30 letters or numbers.',
      });
    }
    if (!rupeesSchema.safeParse(input.amountRupees).success) {
      context.addIssue({
        code: 'custom',
        path: ['amountRupees'],
        message: 'Enter a valid positive amount.',
      });
    }
  })
  .transform((input) => ({
    unit_id: input.unitId,
    amount_paise: rupeesSchema.parse(input.amountRupees),
    mode: input.mode,
    reference: input.reference ? input.reference.toUpperCase() : null,
    paid_on: input.paidOn,
    client_request_id: input.clientRequestId,
  }));

export const billingPaymentConfirmInputSchema = z
  .object({
    paymentId: z.uuid(),
    correctedAmountRupees: z.string().trim().max(32).nullable(),
  })
  .strict()
  .transform((input, context) => {
    if (
      input.correctedAmountRupees === null ||
      input.correctedAmountRupees === ''
    ) {
      return { payment_id: input.paymentId, corrected_amount_paise: null };
    }
    const amount = rupeesSchema.safeParse(input.correctedAmountRupees);
    if (!amount.success) {
      context.addIssue({
        code: 'custom',
        path: ['correctedAmountRupees'],
        message: amount.error.issues[0]?.message ?? 'Enter a valid amount.',
      });
      return z.NEVER;
    }
    return {
      payment_id: input.paymentId,
      corrected_amount_paise: amount.data,
    };
  });

export const billingPaymentRejectInputSchema = z
  .object({
    paymentId: z.uuid(),
    reason: z.string().trim().min(2).max(500),
  })
  .strict()
  .transform(({ paymentId, reason }) => ({
    payment_id: paymentId,
    reason,
  }));

export const billingPaymentSchema = z.object({
  id: z.uuid(),
  unit_id: z.uuid(),
  unit_number: z.string().optional(),
  amount_paise: moneyPaiseSchema,
  mode: z.enum(['upi', 'cash', 'cheque', 'bank_transfer']),
  source: z.enum(['resident_submitted', 'admin_recorded']),
  reference: z.string().nullable(),
  paid_on: z.iso.date(),
  status: z.enum(['awaiting_confirmation', 'confirmed', 'rejected']),
  submitted_by: z.uuid(),
  submitted_by_name: z.string().nullable().optional(),
  confirmed_by: z.uuid().nullable(),
  confirmed_at: timestamp.nullable(),
  rejected_at: timestamp.nullable(),
  reject_reason: z.string().nullable(),
  receipt_no: z.string().nullable(),
  proof_path: z.string().nullable(),
  created_at: timestamp,
  allocated_paise: z.number().int().nonnegative().optional(),
  unallocated_paise: z.string().regex(/^\d+$/).optional(),
});

export const billingPaymentDetailsSchema = billingPaymentSchema.extend({
  society_id: z.uuid(),
  client_request_id: z.uuid().optional(),
  created_by: z.uuid().optional(),
  allocations: z.array(
    z.object({
      bill_id: z.uuid(),
      amount_paise: moneyPaiseSchema,
    }),
  ),
  allocated_paise: z.number().int().nonnegative(),
  unallocated_paise: z.string().regex(/^\d+$/),
});

function optionalRupees(
  value: string,
  context: z.RefinementCtx,
  path: string,
): number | null {
  if (value === '') return null;
  const amount = rupeesSchema.safeParse(value);
  if (amount.success) return amount.data;
  context.addIssue({
    code: 'custom',
    path: [path],
    message: amount.error.issues[0]?.message ?? 'Enter a valid amount.',
  });
  return null;
}

export const billingFineInputSchema = z
  .object({
    unitId: z.uuid(),
    amountRupees: z.string().trim().max(32),
    reason: z.string().trim().min(2).max(160),
    fineDate: z.iso.date(),
  })
  .strict()
  .transform((input, context) => {
    const amount = optionalRupees(input.amountRupees, context, 'amountRupees');
    if (amount === null) {
      if (input.amountRupees === '') {
        context.addIssue({
          code: 'custom',
          path: ['amountRupees'],
          message: 'Enter the fine amount.',
        });
      }
      return z.NEVER;
    }
    return {
      unit_id: input.unitId,
      amount_paise: amount,
      reason: input.reason,
      fine_date: input.fineDate,
    };
  });

export const billingWaiveInputSchema = z
  .object({
    billId: z.uuid(),
    amountRupees: z.string().trim().max(32),
    reason: z.string().trim().min(2).max(500),
    cancel: z.boolean(),
  })
  .strict()
  .transform((input, context) => {
    if (input.cancel && input.amountRupees !== '') {
      context.addIssue({
        code: 'custom',
        path: ['amountRupees'],
        message: 'Cancelling a bill always clears the full amount.',
      });
      return z.NEVER;
    }
    const amount = optionalRupees(input.amountRupees, context, 'amountRupees');
    if (input.amountRupees !== '' && amount === null) return z.NEVER;
    return {
      bill_id: input.billId,
      amount_paise: amount,
      reason: input.reason,
      cancel: input.cancel,
    };
  });

export type BillingPayment = z.infer<typeof billingPaymentSchema>;
