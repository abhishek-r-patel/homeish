// Authorize billing setup and keep configuration changes atomic and validated.
import 'server-only';
import { z } from 'zod';
import { ValidationError } from '../../../core/errors';
import {
  isBillingPaymentProofPath,
  isBillingQrPath,
  SOCIETY_LOGO_CONTENT_TYPES,
  verifyFileAttachment,
} from '../../../core/files/attachments';

import { sendNotificationPushesForRequest } from '../../../core/privileged/notification-delivery';
import { sendBillingReceiptEmailPrivileged } from '../../../core/privileged';

import { billingRpc as rpc, readBillingPaymentDetails } from './queries';
import {
  billingPaymentConfirmInputSchema,
  billingPaymentDetailsSchema,
  billingPaymentRecordInputSchema,
  billingPaymentRejectInputSchema,
  billingPaymentSchema,
  billingPaymentSubmitInputSchema,
  billingReceiptSchema,
  paymentDetailsInputSchema,
  paymentDetailsSchema,
} from '../schemas/validation';
import { formatRupees } from './format';

import { getContext, parseInput } from './service-helpers';
export async function submitBillingPayment(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:payments:submit',
    true,
    requestId,
  );
  const parsed = parseInput(billingPaymentSubmitInputSchema, input);
  if (parsed.proof_path !== null) {
    if (
      !isBillingPaymentProofPath(parsed.proof_path, societyId, parsed.unit_id)
    ) {
      throw new ValidationError({
        proofPath: 'Choose a payment proof for this unit.',
      });
    }
    await verifyFileAttachment(context, {
      bucket: 'payment-proofs',
      contentTypes: ['image/jpeg', 'image/png'],
      ownerPath: `${societyId}/${parsed.unit_id}/payments`,
      path: parsed.proof_path,
      societyId,
    });
  }
  const result = await rpc(
    context,
    'billing_payment_submit',
    {
      p_society_id: societyId,
      p_unit_id: parsed.unit_id,
      p_amount_paise: parsed.amount_paise,
      p_reference: parsed.reference,
      p_paid_on: parsed.paid_on,
      p_proof_path: parsed.proof_path,
      p_client_request_id: parsed.client_request_id,
      p_request_id: context.requestId,
    },
    billingPaymentSchema,
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function confirmBillingPayment(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:payments:manage',
    true,
    requestId,
  );
  const parsed = parseInput(billingPaymentConfirmInputSchema, input);
  const result = await rpc(
    context,
    'billing_payment_confirm',
    {
      p_society_id: societyId,
      p_payment_id: parsed.payment_id,
      p_corrected_amount: parsed.corrected_amount_paise,
      p_request_id: context.requestId,
    },
    billingPaymentSchema,
  );
  await sendNotificationPushesForRequest(context.requestId);
  await emailBillingReceipt(context, societyId, result.id);
  return result;
}

export async function rejectBillingPayment(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:payments:manage',
    true,
    requestId,
  );
  const parsed = parseInput(billingPaymentRejectInputSchema, input);
  const result = await rpc(
    context,
    'billing_payment_reject',
    {
      p_society_id: societyId,
      p_payment_id: parsed.payment_id,
      p_reason: parsed.reason,
      p_request_id: context.requestId,
    },
    billingPaymentSchema,
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function recordBillingPayment(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:payments:manage',
    true,
    requestId,
  );
  const parsed = parseInput(billingPaymentRecordInputSchema, input);
  const result = await rpc(
    context,
    'billing_payment_record',
    {
      p_society_id: societyId,
      p_unit_id: parsed.unit_id,
      p_amount_paise: parsed.amount_paise,
      p_mode: parsed.mode,
      p_reference: parsed.reference,
      p_paid_on: parsed.paid_on,
      p_client_request_id: parsed.client_request_id,
      p_request_id: context.requestId,
    },
    billingPaymentSchema,
  );
  await sendNotificationPushesForRequest(context.requestId);
  await emailBillingReceipt(context, societyId, result.id);
  return result;
}

export async function listBillingPayments(
  page: number,
  pageSize: number,
  status?: 'awaiting_confirmation' | 'confirmed' | 'rejected',
) {
  const { context, societyId } = await getContext('billing:payments:read');
  if (!Number.isInteger(page) || page < 1)
    throw new ValidationError({ page: 'Choose a valid payment page.' });
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100)
    throw new ValidationError({ pageSize: 'Choose a valid page size.' });
  return rpc(
    context,
    'billing_payments_list',
    {
      p_society_id: societyId,
      p_limit: pageSize,
      p_offset: (page - 1) * pageSize,
      p_status: status ?? null,
    },
    z.array(billingPaymentSchema),
  );
}

export async function getBillingPayment(paymentId: string) {
  const { context, societyId } = await getContext('billing:payments:read');
  const id = parseInput(z.uuid(), paymentId);
  return rpc(
    context,
    'billing_payment_get',
    { p_society_id: societyId, p_payment_id: id },
    billingPaymentDetailsSchema,
  );
}

export async function updateBillingPaymentDetails(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'billing:payment_details:manage',
    true,
    requestId,
  );
  const details = parseInput(paymentDetailsInputSchema, input);
  if (details.qrPath !== null) {
    if (!isBillingQrPath(details.qrPath, societyId)) {
      throw new ValidationError({
        qrPath: 'Choose a QR image for this society.',
      });
    }
    await verifyFileAttachment(context, {
      bucket: 'society-assets',
      contentTypes: SOCIETY_LOGO_CONTENT_TYPES,
      ownerPath: `${societyId}/billing-qr`,
      path: details.qrPath,
      societyId,
    });
  }
  const previous = await readBillingPaymentDetails(context, societyId);
  const changed =
    previous === null ||
    previous.upi_id !== details.upiId ||
    previous.payee_name !== details.payeeName ||
    previous.qr_path !== details.qrPath;
  const saved = await rpc(
    context,
    'billing_payment_details_update',
    {
      p_society_id: societyId,
      p_upi_id: details.upiId,
      p_payee_name: details.payeeName,
      p_qr_path: details.qrPath,
      p_expected_updated_at: details.expectedUpdatedAt,
      p_request_id: context.requestId,
    },
    paymentDetailsSchema,
  );
  await sendNotificationPushesForRequest(context.requestId);
  let cleanupFailed = false;
  if (previous?.qr_path && previous.qr_path !== saved.qr_path) {
    try {
      const { error } = await context.db.storage
        .from('society-assets')
        .remove([previous.qr_path]);
      if (error) throw new Error('QR cleanup failed.');
    } catch {
      cleanupFailed = true;
      context.logger.warn('billing.qr_cleanup_failed');
    }
  }
  return {
    details: saved,
    message: cleanupFailed
      ? 'Payment details saved and the society team notified. The previous QR image could not be removed.'
      : changed
        ? 'Payment details saved and the society team notified.'
        : 'Payment details are unchanged. No new notifications were sent.',
  };
}

type BillingContext = Awaited<ReturnType<typeof getContext>>['context'];

export const billingBillMutationSchema = z.object({
  id: z.uuid(),
  unit_id: z.uuid(),
  kind: z.enum(['regular', 'fine', 'late_fee', 'interest', 'opening_dues']),
  title: z.string(),
  outstanding_paise: z.number().int().nonnegative(),
});

export async function readBillingReceipt(
  context: BillingContext,
  societyId: string,
  paymentId: string,
) {
  return rpc(
    context,
    'billing_receipt_get',
    { p_society_id: societyId, p_payment_id: paymentId },
    billingReceiptSchema,
  );
}

async function emailBillingReceipt(
  context: BillingContext,
  societyId: string,
  paymentId: string,
) {
  try {
    const receipt = await readBillingReceipt(context, societyId, paymentId);
    const lines = [
      `Payment received for ${receipt.unit_label} ${receipt.unit_number}, ${receipt.society_name}.`,
      '',
      `Receipt number: ${receipt.receipt_no}`,
      `Amount: ${formatRupees(receipt.amount_paise)}`,
      `Paid on: ${receipt.paid_on}`,
      ...(receipt.allocations.length > 0
        ? [
            '',
            'Applied to:',
            ...receipt.allocations.map(
              (item) => `- ${item.title}: ${formatRupees(item.amount_paise)}`,
            ),
          ]
        : []),
      '',
      'Download the PDF receipt from Billing > Receipts in Homeish.',
    ];
    await sendBillingReceiptEmailPrivileged({
      societyId,
      paymentId,
      subject: `Payment receipt ${receipt.receipt_no}`,
      textContent: lines.join('\n'),
    });
  } catch {
    context.logger.warn('billing.receipt_email_failed');
  }
}
