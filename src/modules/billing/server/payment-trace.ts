// Read a payment trace without granting proof or financial write authority.
import 'server-only';

import { z } from 'zod';
import { getContext } from './service-helpers';
import { billingRpc } from './queries';

export const paymentTraceSchema = z
  .object({
    payment_id: z.uuid(),
    unit_id: z.uuid(),
    unit_number: z.string(),
    payment: z.object({
      amount_paise: z.number().int().positive(),
      mode: z.enum(['upi', 'cash', 'cheque', 'bank_transfer']),
      reference: z.string().nullable(),
      paid_on: z.iso.date(),
      status: z.enum(['awaiting_confirmation', 'confirmed', 'rejected']),
      receipt_no: z.string().nullable(),
      confirmed_at: z.iso.datetime({ offset: true }).nullable(),
    }),
    allocations: z.array(
      z.object({
        bill_id: z.uuid(),
        bill_title: z.string(),
        period_start: z.iso.date(),
        due_date: z.iso.date(),
        amount_paise: z.number().int().positive(),
      }),
    ),
    allocated_paise: z.number().int().nonnegative(),
    unused_credit_paise: z.number().int().nonnegative(),
    later_credit_use: z.array(
      z.object({
        bill_id: z.uuid(),
        bill_title: z.string(),
        period_start: z.iso.date(),
        amount_paise: z.number().int().positive(),
      }),
    ),
    book_access: z.enum(['available', 'unavailable']),
    book_entries: z.array(
      z.object({
        id: z.uuid(),
        account_id: z.uuid(),
        account_name: z.string(),
        entry_date: z.iso.date(),
        direction: z.enum(['in', 'out']),
        amount_paise: z.number().int().positive(),
        source: z.string(),
        reverses_entry_id: z.uuid().nullable(),
        month_closed: z.boolean(),
        fund_allocations: z.array(
          z.object({
            fund_id: z.uuid().nullable(),
            fund_name: z.string().nullable(),
            amount_paise: z.number().int().positive(),
          }),
        ),
      }),
    ),
    closed_months: z.array(z.iso.date()),
    unresolved: z.array(z.string()),
  })
  .transform((value) => ({
    ...value,
    allocated_paise: Number(value.allocated_paise),
    unused_credit_paise: Number(value.unused_credit_paise),
  }));

export async function traceBillingPayment(paymentId: string) {
  const { context, societyId } = await getContext('billing:payments:read');
  return billingRpc(
    context,
    'billing_payment_trace',
    {
      p_society_id: societyId,
      p_payment_id: paymentId,
    },
    paymentTraceSchema,
  );
}

export type PaymentTrace = z.infer<typeof paymentTraceSchema>;
