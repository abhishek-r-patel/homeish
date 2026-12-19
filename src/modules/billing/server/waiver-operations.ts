// Route bill forgiveness through direct mode or an independent pending review.
import 'server-only';

import { z } from 'zod';
import { MAX_MONEY_PAISE, rupeesSchema } from '../schemas/validation';
import { billingRpc } from './queries';
import { getContext, parseInput } from './service-helpers';

const requestInput = z
  .object({
    billId: z.uuid(),
    amountRupees: z.string().trim().max(32),
    reason: z.string().trim().min(2).max(500),
    cancel: z.boolean(),
    expectedOutstandingPaise: z.number().int().positive().max(MAX_MONEY_PAISE),
    clientRequestId: z.uuid(),
  })
  .strict()
  .transform((value, context) => {
    if (value.cancel && value.amountRupees !== '') {
      context.addIssue({
        code: 'custom',
        path: ['amountRupees'],
        message: 'Cancelling a bill clears the full amount.',
      });
      return z.NEVER;
    }
    const amount =
      value.amountRupees === ''
        ? null
        : rupeesSchema.safeParse(value.amountRupees);
    if (amount && !amount.success) {
      context.addIssue({
        code: 'custom',
        path: ['amountRupees'],
        message: 'Enter a valid positive amount.',
      });
      return z.NEVER;
    }
    return {
      ...value,
      amountPaise: amount === null ? null : amount.data,
    };
  });

export async function requestBillingBillWaiver(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'billing:bills:manage',
    true,
    requestId,
  );
  const value = parseInput(requestInput, input);
  return billingRpc(
    context,
    'billing_waiver_request',
    {
      p_society_id: societyId,
      p_bill_id: value.billId,
      p_amount_paise: value.amountPaise,
      p_reason: value.reason,
      p_cancel: value.cancel,
      p_expected_outstanding_paise: value.expectedOutstandingPaise,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.unknown(),
  );
}

export async function reviewBillingBillWaiver(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'billing:waivers:review',
    true,
    requestId,
  );
  const value = parseInput(
    z.object({
      requestId: z.uuid(),
      decision: z.enum(['approve', 'reject']),
      reason: z.string().trim().max(500),
      clientRequestId: z.uuid(),
    }),
    input,
  );
  return billingRpc(
    context,
    'billing_waiver_review',
    {
      p_society_id: societyId,
      p_request_id_uuid: value.requestId,
      p_decision: value.decision,
      p_reason: value.reason,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.object({
      id: z.uuid(),
      state: z.enum(['pending', 'approved', 'rejected', 'withdrawn']),
    }),
  );
}

export async function listBillingBillWaivers(billId: string) {
  const { context, societyId } = await getContext('billing:bills:read');
  return billingRpc(
    context,
    'billing_waiver_requests_list',
    {
      p_society_id: societyId,
      p_bill_id: parseInput(z.uuid(), billId),
    },
    z.array(
      z.object({
        id: z.uuid(),
        bill_id: z.uuid(),
        kind: z.enum(['waiver', 'cancel']),
        amount_paise: z.number().int().positive(),
        reason: z.string(),
        outstanding_paise: z.number().int().positive(),
        state: z.enum(['pending', 'approved', 'rejected', 'withdrawn']),
        proposer_name: z.string().nullable(),
        decision_reason: z.string().nullable(),
        created_at: z.iso.datetime({ offset: true }),
      }),
    ),
  );
}

export async function withdrawBillingBillWaiver(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'billing:bills:manage',
    true,
    requestId,
  );
  const value = parseInput(
    z.object({
      requestId: z.uuid(),
      reason: z.string().trim().min(2).max(500),
    }),
    input,
  );
  return billingRpc(
    context,
    'billing_waiver_withdraw',
    {
      p_society_id: societyId,
      p_request_id_uuid: value.requestId,
      p_reason: value.reason,
      p_request_id: context.requestId,
    },
    z.object({ id: z.uuid(), state: z.literal('withdrawn') }),
  );
}
