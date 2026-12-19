// Save and confirm fixed work-order evidence without changing approval or payment authority.
import 'server-only';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import {
  vendorOrderLinesConfirmInputSchema,
  vendorOrderLineSetResultSchema,
  vendorOrderLinesSaveInputSchema,
} from '../schemas/order-evidence';
import {
  vendorReceiptEventSchema,
  vendorReceiptInputSchema,
} from '../schemas/receipt-evidence';
import {
  vendorServiceReceiptReviewInputSchema,
  vendorServiceReceiptSchema,
  vendorServiceReceiptSubmitInputSchema,
} from '../schemas/service-receipts';
import { getVendorContext } from './operations';

export async function saveVendorOrderLines(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorOrderLinesSaveInputSchema, input);
  return callModuleRpc(
    context,
    'vendor_order_lines_save',
    {
      p_society_id: societyId,
      p_work_order_id: values.workOrderId,
      p_line_set_id: values.lineSetId,
      p_lines: values.lines,
      p_expected_order_version: values.expectedOrderVersion,
      p_expected_line_revision: values.expectedLineRevision,
      p_reason: values.reason,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    vendorOrderLineSetResultSchema,
    'The order lines were not saved. They must add exactly to the fixed order value.',
  );
}

export async function confirmVendorOrderLines(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorOrderLinesConfirmInputSchema, input);
  return callModuleRpc(
    context,
    'vendor_order_lines_confirm',
    {
      p_society_id: societyId,
      p_line_set_id: values.lineSetId,
      p_expected_order_version: values.expectedOrderVersion,
      p_expected_line_revision: values.expectedLineRevision,
      p_request_id: context.requestId,
    },
    vendorOrderLineSetResultSchema,
    'The order lines were not confirmed. Refresh the current draft and retry.',
  );
}

export async function recordVendorReceipt(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorReceiptInputSchema, input);
  return callModuleRpc(
    context,
    'vendor_receipt_record',
    {
      p_society_id: societyId,
      p_line_id: values.lineId,
      p_event_kind: values.eventKind,
      p_parent_event_id: values.parentEventId,
      p_reversal_of_event_id: values.reversalOfEventId,
      p_delivered_thousandths: values.deliveredThousandths,
      p_accepted_thousandths: values.acceptedThousandths,
      p_rejected_thousandths: values.rejectedThousandths,
      p_returned_thousandths: values.returnedThousandths,
      p_reason: values.reason,
      p_evidence_reference: values.evidenceReference,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    vendorReceiptEventSchema,
    'The receipt action was not saved. Check the source event, quantity and evidence.',
  );
}

export async function submitVendorServiceReceipt(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorServiceReceiptSubmitInputSchema, input);
  return callModuleRpc(
    context,
    'vendor_service_receipt_submit',
    {
      p_society_id: societyId,
      p_line_id: values.lineId,
      p_submitted_thousandths: values.submittedThousandths,
      p_evidence_reference: values.evidenceReference,
      p_summary: values.summary,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    vendorServiceReceiptSchema,
    'The service milestone was not submitted. Check the confirmed line and evidence.',
  );
}

export async function reviewVendorServiceReceipt(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorServiceReceiptReviewInputSchema, input);
  return callModuleRpc(
    context,
    'vendor_service_receipt_review',
    {
      p_society_id: societyId,
      p_event_id: values.eventId,
      p_decision: values.decision,
      p_reason: values.reason,
      p_request_id: context.requestId,
    },
    vendorServiceReceiptSchema,
    'The service review was not saved. Another administrator must review the evidence.',
  );
}
