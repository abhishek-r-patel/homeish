// Run purchase requests, quotes, approvals and expense-draft operations.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import {
  vendorQuoteInputSchema,
  vendorQuoteOverrideInputSchema,
  vendorQuoteRemoveInputSchema,
  vendorQuoteSelectInputSchema,
  vendorRequestCancelInputSchema,
  vendorRequestDecisionInputSchema,
  vendorRequestInputSchema,
  vendorRequestRejectInputSchema,
  vendorRequestSubmitInputSchema,
} from '../schemas/vendor-inputs';
import {
  vendorApproveResultSchema,
  vendorExpenseDraftStatusSchema,
  vendorRequestDetailSchema,
} from '../schemas/vendor-read-models';
import { getVendorContext } from './operations';

export async function getPurchaseRequestDetail(purchaseRequestId: string) {
  const { context, societyId } = await getVendorContext('vendor:list');
  const id = parseModuleInput(z.uuid(), purchaseRequestId);
  return callModuleRpc(
    context,
    'vendor_request_get',
    { p_society_id: societyId, p_purchase_request_id: id },
    vendorRequestDetailSchema,
    'Could not load this purchase request. Refresh and retry.',
  );
}

export async function savePurchaseRequest(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:request',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorRequestInputSchema, input);
  return callModuleRpc(
    context,
    'vendor_request_save',
    {
      p_society_id: societyId,
      p_purchase_request_id: values.purchaseRequestId,
      p_title: values.title,
      p_description: values.description,
      p_category: values.category,
      p_estimated_amount_paise: values.estimatedAmountPaise,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The purchase request was not saved. Only a draft can be edited.',
  );
}

export async function addPurchaseQuote(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:request',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorQuoteInputSchema, input);
  return callModuleRpc(
    context,
    'vendor_quote_add',
    {
      p_society_id: societyId,
      p_purchase_request_id: values.purchaseRequestId,
      p_vendor_id: values.vendorId,
      p_amount_paise: values.amountPaise,
      p_note: values.note,
      p_file_path: values.filePath,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The quote was not added. Quotes can change only while the request is a draft, and each vendor quotes once.',
  );
}

export async function removePurchaseQuote(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:request',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorQuoteRemoveInputSchema, input);
  await callModuleRpc(
    context,
    'vendor_quote_remove',
    {
      p_society_id: societyId,
      p_quote_id: values.quoteId,
      p_request_id: context.requestId,
    },
    z.null(),
    'The quote was not removed. Quotes can change only while the request is a draft.',
  );
}

export async function selectPurchaseQuote(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:request',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorQuoteSelectInputSchema, input);
  await callModuleRpc(
    context,
    'vendor_quote_select',
    {
      p_society_id: societyId,
      p_purchase_request_id: values.purchaseRequestId,
      p_quote_id: values.quoteId,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    z.null(),
    'The quote was not selected. Quotes can change only while the request is a draft.',
  );
}

export async function overrideQuoteRule(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorQuoteOverrideInputSchema, input);
  await callModuleRpc(
    context,
    'vendor_quote_override',
    {
      p_society_id: societyId,
      p_purchase_request_id: values.purchaseRequestId,
      p_reason: values.reason,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    z.null(),
    'The override was not saved. Give a reason of 5 to 500 characters while the request is a draft.',
  );
}

export async function submitPurchaseRequest(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:request',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorRequestSubmitInputSchema, input);
  await callModuleRpc(
    context,
    'vendor_request_submit',
    {
      p_society_id: societyId,
      p_purchase_request_id: values.purchaseRequestId,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    z.null(),
    'The request was not submitted. Select a quote and collect the quotes the rule needs first.',
  );
}

export async function approvePurchaseRequest(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getVendorContext(
    'vendor:approve',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorRequestDecisionInputSchema, input);
  return callModuleRpc(
    context,
    'vendor_request_approve',
    {
      p_society_id: societyId,
      p_purchase_request_id: values.purchaseRequestId,
      p_request_id: context.requestId,
    },
    vendorApproveResultSchema,
    'The request was not approved. Refresh and retry.',
  );
}

export async function rejectPurchaseRequest(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:approve',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorRequestRejectInputSchema, input);
  await callModuleRpc(
    context,
    'vendor_request_reject',
    {
      p_society_id: societyId,
      p_purchase_request_id: values.purchaseRequestId,
      p_reason: values.reason,
      p_request_id: context.requestId,
    },
    z.null(),
    'The request was not rejected. Give a reason of up to 500 characters.',
  );
}

export async function cancelPurchaseRequest(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:request',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorRequestCancelInputSchema, input);
  await callModuleRpc(
    context,
    'vendor_request_cancel',
    {
      p_society_id: societyId,
      p_purchase_request_id: values.purchaseRequestId,
      p_reason: values.reason,
      p_request_id: context.requestId,
    },
    z.null(),
    'The request was not cancelled. Refresh and retry.',
  );
}

export async function retryPurchaseExpenseDraft(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorRequestDecisionInputSchema, input);
  return callModuleRpc(
    context,
    'vendor_expense_draft_retry',
    {
      p_society_id: societyId,
      p_purchase_request_id: values.purchaseRequestId,
      p_request_id: context.requestId,
    },
    vendorExpenseDraftStatusSchema,
    'The expense draft was not created. Refresh and retry.',
  );
}
