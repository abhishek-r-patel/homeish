// Preview and save complete invoice splits without changing bills or payments.
import 'server-only';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import {
  vendorInvoiceSplitPreviewInputSchema,
  vendorInvoiceDifferenceResolveInputSchema,
  vendorInvoiceMatchReviewSchema,
  vendorInvoiceMatchReviewsSchema,
  vendorInvoiceReviewSchema,
  vendorInvoiceSplitsSchema,
  vendorInvoiceSplitResultSchema,
  vendorInvoiceSplitSaveInputSchema,
} from '../schemas/invoice-match';
import { getVendorContext } from './operations';

export async function previewVendorInvoiceSplit(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorInvoiceSplitPreviewInputSchema, input);
  return callModuleRpc(
    context,
    'vendor_invoice_split_preview',
    {
      p_society_id: societyId,
      p_bill_id: values.billId,
      p_expected_bill_version: values.expectedBillVersion,
      p_allocations: values.allocations,
      p_request_id: context.requestId,
    },
    vendorInvoiceSplitResultSchema,
    'The invoice split could not be previewed. Refresh the bill and order evidence.',
  );
}

export async function saveVendorInvoiceSplit(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorInvoiceSplitSaveInputSchema, input);
  return callModuleRpc(
    context,
    'vendor_invoice_split_save',
    {
      p_society_id: societyId,
      p_bill_id: values.billId,
      p_expected_bill_version: values.expectedBillVersion,
      p_replaces_set_id: values.replacesSetId,
      p_allocations: values.allocations,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    vendorInvoiceSplitResultSchema,
    'The invoice split was not saved. Refresh changed order evidence and allocate the full bill.',
  );
}

export async function resolveVendorInvoiceDifference(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(
    vendorInvoiceDifferenceResolveInputSchema,
    input,
  );
  return callModuleRpc(
    context,
    'vendor_invoice_difference_resolve',
    {
      p_society_id: societyId,
      p_bill_id: values.billId,
      p_split_set_id: values.splitSetId,
      p_reason: values.reason,
      p_evidence_reference: values.evidenceReference,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    vendorInvoiceMatchReviewSchema,
    'The difference could not be resolved. Refresh the current split and add supporting evidence.',
  );
}

export async function getVendorInvoiceReview() {
  const { context, societyId } = await getVendorContext('vendor:list');
  const [splits, reviews] = await Promise.all([
    callModuleRpc(
      context,
      'vendor_invoice_splits_get',
      { p_society_id: societyId },
      vendorInvoiceSplitsSchema,
      'Could not load invoice splits.',
    ),
    callModuleRpc(
      context,
      'vendor_invoice_match_reviews_get',
      { p_society_id: societyId },
      vendorInvoiceMatchReviewsSchema,
      'Could not load invoice difference reviews.',
    ),
  ]);
  return vendorInvoiceReviewSchema.parse({
    can_manage: splits.can_manage,
    splits: splits.splits,
    reviews: reviews.reviews,
  });
}
