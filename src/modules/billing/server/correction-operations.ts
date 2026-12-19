// Preview and commit one locked, linked Billing payment correction.
import 'server-only';

import { z } from 'zod';
import {
  billingPaymentCorrectionInputSchema,
  billingPaymentCorrectionPreviewInputSchema,
  billingPaymentCorrectionPreviewSchema,
} from '../schemas/payment-validation';
import { billingRpc } from './queries';
import { getContext, parseInput } from './service-helpers';

export async function previewBillingPaymentCorrection(input: unknown) {
  const { context, societyId } = await getContext('billing:payments:read');
  const value = parseInput(billingPaymentCorrectionPreviewInputSchema, input);
  return billingRpc(
    context,
    'billing_payment_correction_preview',
    {
      p_society_id: societyId,
      p_payment_id: value.payment_id,
      p_replacement_unit_id: value.replacement_unit_id,
      p_replacement_amount_paise: value.replacement_amount_paise,
      p_effective_on: value.effective_on,
    },
    billingPaymentCorrectionPreviewSchema,
  );
}

export async function correctBillingPayment(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:payments:manage',
    true,
    requestId,
  );
  const value = parseInput(billingPaymentCorrectionInputSchema, input);
  return billingRpc(
    context,
    'billing_payment_correct',
    {
      p_society_id: societyId,
      p_payment_id: value.payment_id,
      p_replacement_unit_id: value.replacement_unit_id,
      p_replacement_amount_paise: value.replacement_amount_paise,
      p_effective_on: value.effective_on,
      p_reason: value.reason,
      p_evidence_reference: value.evidence_reference,
      p_preview_hash: value.preview_hash,
      p_client_request_id: value.client_request_id,
      p_request_id: context.requestId,
    },
    z.object({
      id: z.uuid().optional(),
      correction_id: z.uuid().optional(),
      replacement_payment_id: z.uuid().nullable(),
      replacement: z.unknown().optional(),
    }),
  );
}
