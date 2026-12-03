// Run vendor records, settings, documents and ratings through audited operations.
import 'server-only';
import { z } from 'zod';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import {
  vendorActiveInputSchema,
  vendorBlacklistInputSchema,
  vendorDocumentArchiveInputSchema,
  vendorDocumentInputSchema,
  vendorInputSchema,
  vendorRatingInputSchema,
  vendorSettingsInputSchema,
} from '../schemas/vendor-inputs';
import { vendorDetailSchema } from '../schemas/vendor-read-models';
import { getVendorContext } from './operations';

export async function getVendorDetail(vendorId: string) {
  const { context, societyId } = await getVendorContext('vendor:list');
  const id = parseModuleInput(z.uuid(), vendorId);
  return callModuleRpc(
    context,
    'vendor_get',
    { p_society_id: societyId, p_vendor_id: id },
    vendorDetailSchema,
    'Could not load this vendor. Refresh and retry.',
  );
}

export async function saveVendorSettings(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorSettingsInputSchema, input);
  await callModuleRpc(
    context,
    'vendor_settings_update',
    {
      p_society_id: societyId,
      p_quote_threshold_paise: values.quoteThresholdPaise,
      p_quotes_above_threshold: values.quotesAboveThreshold,
      p_approvals_required: values.approvalsRequired,
      p_request_id: context.requestId,
    },
    z.null(),
    'The settings were not saved. Use a threshold of ₹0 or more, 1 to 5 quotes and 0 to 5 approvals.',
  );
}

export async function saveVendor(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const vendor = parseModuleInput(vendorInputSchema, input);
  return callModuleRpc(
    context,
    'vendor_save',
    {
      p_society_id: societyId,
      p_vendor_id: vendor.vendorId,
      p_name: vendor.name,
      p_category: vendor.category,
      p_contact_person: vendor.contactPerson,
      p_phone: vendor.phone,
      p_email: vendor.email,
      p_gstin: vendor.gstin,
      p_pan: vendor.pan,
      p_payment_terms_days: vendor.paymentTermsDays,
      p_onboarded_date: vendor.onboardedDate,
      p_notes: vendor.notes,
      p_expected_version: vendor.expectedVersion,
      p_client_request_id: vendor.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The vendor was not saved. Check the phone, email and GSTIN, and use a name no other vendor uses.',
  );
}

export async function setVendorActive(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorActiveInputSchema, input);
  await callModuleRpc(
    context,
    'vendor_set_active',
    {
      p_society_id: societyId,
      p_vendor_id: values.vendorId,
      p_active: values.active,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    z.null(),
    'The vendor was not updated. Refresh and retry.',
  );
}

export async function setVendorBlacklisted(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorBlacklistInputSchema, input);
  await callModuleRpc(
    context,
    'vendor_set_blacklisted',
    {
      p_society_id: societyId,
      p_vendor_id: values.vendorId,
      p_blacklisted: values.blacklisted,
      p_expected_version: values.expectedVersion,
      p_reason: values.reason,
      p_request_id: context.requestId,
    },
    z.null(),
    'The blacklist status was not updated. Enter a reason and refresh the vendor before retrying.',
  );
}

export async function addVendorDocument(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorDocumentInputSchema, input);
  return callModuleRpc(
    context,
    'vendor_document_add',
    {
      p_society_id: societyId,
      p_vendor_id: values.vendorId,
      p_title: values.title,
      p_path: values.path,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The document was not attached. Upload a PDF, JPEG or PNG up to 5 MB and retry.',
  );
}

export async function archiveVendorDocument(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorDocumentArchiveInputSchema, input);
  await callModuleRpc(
    context,
    'vendor_document_archive',
    {
      p_society_id: societyId,
      p_document_id: values.documentId,
      p_request_id: context.requestId,
    },
    z.null(),
    'The document was not archived. Refresh and retry.',
  );
}

export async function saveVendorRating(input: unknown, requestId: string) {
  const { context, societyId } = await getVendorContext(
    'vendor:rate',
    true,
    requestId,
  );
  const values = parseModuleInput(vendorRatingInputSchema, input);
  await callModuleRpc(
    context,
    'vendor_rating_save',
    {
      p_society_id: societyId,
      p_vendor_id: values.vendorId,
      p_stars: values.stars,
      p_comment: values.comment,
      p_request_id: context.requestId,
    },
    z.null(),
    'The rating was not saved. Choose 1 to 5 stars.',
  );
}
