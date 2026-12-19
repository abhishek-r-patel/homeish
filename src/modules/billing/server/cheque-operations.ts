// Keep cheque intake, physical evidence and bank settlement as distinct steps.
import 'server-only';

import { z } from 'zod';
import {
  billingChequeReceiveInputSchema,
  billingChequeReportInputSchema,
  billingChequeSchema,
} from '../schemas/payment-validation';
import { billingRpc } from './queries';
import { getContext, parseInput } from './service-helpers';

const versionInput = z.object({
  chequeId: z.uuid(),
  expectedVersion: z.number().int().positive(),
  clientRequestId: z.uuid(),
});

export async function listBillingCheques() {
  const { context, societyId } = await getContext('billing:payments:read');
  return billingRpc(
    context,
    'billing_cheques_list',
    { p_society_id: societyId },
    z.array(billingChequeSchema),
  );
}

export async function reportBillingCheque(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:payments:submit',
    true,
    requestId,
  );
  const value = parseInput(billingChequeReportInputSchema, input);
  return billingRpc(
    context,
    'billing_cheque_report',
    {
      p_society_id: societyId,
      p_unit_id: value.unit_id,
      p_amount_paise: value.amount_paise,
      p_cheque_number: value.cheque_number,
      p_cheque_date: value.cheque_date,
      p_client_request_id: value.client_request_id,
      p_request_id: context.requestId,
    },
    z.object({ id: z.uuid(), version: z.number().int().positive() }),
  );
}

export async function receiveBillingCheque(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:payments:manage',
    true,
    requestId,
  );
  const value = parseInput(billingChequeReceiveInputSchema, input);
  return billingRpc(
    context,
    'billing_cheque_receive',
    {
      p_society_id: societyId,
      p_cheque_id: value.cheque_id,
      p_unit_id: value.unit_id,
      p_amount_paise: value.amount_paise,
      p_cheque_number: value.cheque_number,
      p_cheque_date: value.cheque_date,
      p_handover_on: value.handover_on,
      p_expected_version: value.expected_version,
      p_client_request_id: value.client_request_id,
      p_request_id: context.requestId,
    },
    z.object({ id: z.uuid(), version: z.number().int().positive() }),
  );
}

export async function recordBillingChequeDeposit(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'billing:payments:manage',
    true,
    requestId,
  );
  const value = parseInput(
    versionInput.extend({
      depositOn: z.iso.date().nullable(),
      previousAttemptId: z.uuid().nullable(),
    }),
    input,
  );
  return billingRpc(
    context,
    'billing_cheque_record_deposit',
    {
      p_society_id: societyId,
      p_cheque_id: value.chequeId,
      p_deposit_on: value.depositOn,
      p_previous_attempt_id: value.previousAttemptId,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.object({ deposit_date_unknown: z.boolean() }),
  );
}

export async function clearBillingCheque(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:payments:manage',
    true,
    requestId,
  );
  const value = parseInput(
    versionInput.extend({
      bankCreditOn: z.iso.date(),
      evidenceReference: z.string().trim().min(1).max(200),
    }),
    input,
  );
  return billingRpc(
    context,
    'billing_cheque_clear',
    {
      p_society_id: societyId,
      p_cheque_id: value.chequeId,
      p_bank_credit_on: value.bankCreditOn,
      p_evidence_reference: value.evidenceReference,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.object({ cheque: z.unknown(), payment: z.unknown() }),
  );
}

export async function withdrawBillingCheque(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:payments:submit',
    true,
    requestId,
  );
  const value = parseInput(versionInput.omit({ clientRequestId: true }), input);
  return billingRpc(
    context,
    'billing_cheque_withdraw',
    {
      p_society_id: societyId,
      p_cheque_id: value.chequeId,
      p_expected_version: value.expectedVersion,
      p_request_id: context.requestId,
    },
    z.object({ id: z.uuid(), version: z.number().int().positive() }),
  );
}

export async function reviewBillingChequeReturn(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'billing:payments:manage',
    true,
    requestId,
  );
  const value = parseInput(
    versionInput.extend({
      bankReturnOn: z.iso.date(),
      bankReason: z.string().trim().min(2).max(500),
      bankReasonCode: z.string().trim().max(80),
      bankReference: z.string().trim().max(120),
      responsibility: z.enum([
        'payer',
        'technical',
        'society_delay',
        'unclear',
      ]),
      reason: z.string().trim().min(2).max(1000),
      evidenceReference: z.string().trim().min(1).max(200),
    }),
    input,
  );
  return billingRpc(
    context,
    'billing_cheque_review_return',
    {
      p_society_id: societyId,
      p_cheque_id: value.chequeId,
      p_bank_return_on: value.bankReturnOn,
      p_bank_reason: value.bankReason,
      p_bank_reason_code: value.bankReasonCode,
      p_bank_reference: value.bankReference,
      p_responsibility: value.responsibility,
      p_admin_reason: value.reason,
      p_evidence_reference: value.evidenceReference,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.object({ id: z.uuid(), state: z.string(), version: z.number() }),
  );
}

export async function requestBillingChequeReplacement(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'billing:payments:manage',
    true,
    requestId,
  );
  const value = parseInput(
    versionInput.extend({
      reason: z.string().trim().min(2).max(1000),
      evidenceReference: z.string().trim().min(1).max(200),
      deadline: z.iso.date(),
    }),
    input,
  );
  return billingRpc(
    context,
    'billing_cheque_replacement_request',
    {
      p_society_id: societyId,
      p_cheque_id: value.chequeId,
      p_reason: value.reason,
      p_evidence_reference: value.evidenceReference,
      p_deadline: value.deadline,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.object({
      id: z.uuid(),
      version: z.number(),
      replacement_deadline: z.iso.date(),
    }),
  );
}

export async function markBillingChequeNotReceived(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'billing:payments:manage',
    true,
    requestId,
  );
  const value = parseInput(
    versionInput.extend({ reason: z.string().trim().min(2).max(1000) }),
    input,
  );
  return billingRpc(
    context,
    'billing_cheque_mark_not_received',
    {
      p_society_id: societyId,
      p_cheque_id: value.chequeId,
      p_reason: value.reason,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.object({ id: z.uuid(), state: z.literal('not_received') }),
  );
}

export async function previewBillingChequeMissedCharges(chequeId: string) {
  const { context, societyId } = await getContext('billing:payments:read');
  return billingRpc(
    context,
    'billing_cheque_preview_missed_charges',
    {
      p_society_id: societyId,
      p_cheque_id: parseInput(z.uuid(), chequeId),
    },
    z.object({
      cheque_id: z.uuid(),
      charges: z.array(
        z.object({
          bill_id: z.uuid(),
          source_period: z.iso.date(),
          charge_kind: z.enum(['late_fee', 'interest']),
          protected_paise: z.number().int().nonnegative(),
          fee_rule: z.unknown(),
          grace_days: z.number().int().nonnegative(),
          prior_amount_paise: z.number().int().nonnegative(),
          missed_amount_paise: z.number().int().nonnegative(),
          uncertain: z.boolean(),
        }),
      ),
    }),
  );
}

export async function confirmBillingChequeMissedCharge(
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
      chequeId: z.uuid(),
      billId: z.uuid(),
      amountPaise: z.number().int().positive(),
      period: z.iso.date(),
      evidenceReference: z.string().trim().min(1).max(200),
      clientRequestId: z.uuid(),
    }),
    input,
  );
  return billingRpc(
    context,
    'billing_cheque_confirm_missed_charge',
    {
      p_society_id: societyId,
      p_cheque_id: value.chequeId,
      p_bill_id: value.billId,
      p_expected_amount_paise: value.amountPaise,
      p_expected_period: value.period,
      p_evidence_reference: value.evidenceReference,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.object({
      charge_review_id: z.uuid(),
      applied_bill_id: z.uuid(),
      amount_paise: z.number().int().positive(),
    }),
  );
}
