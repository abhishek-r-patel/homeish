// Validate vendor settings, vendors, documents and purchase-request input.
import { z } from 'zod';
import { MAX_FILE_BYTES } from '../../../core/files/constraints';
import {
  GSTIN_PATTERN,
  VENDOR_APPROVALS_MAX,
  VENDOR_APPROVALS_MIN,
  VENDOR_EMAIL_PATTERN,
  VENDOR_PAN_PATTERN,
  VENDOR_PHONE_PATTERN,
  VENDOR_QUOTES_MAX,
  VENDOR_QUOTES_MIN,
  VENDOR_QUOTE_THRESHOLD_MAX_PAISE,
  normalizeGstin,
  normalizeVendorPan,
  optionalText,
  paise,
  requiredText,
  vendorFilePathSchema,
  vendorFileContentTypeSchema,
  version,
} from './common';

export const vendorSettingsInputSchema = z
  .object({
    quoteThresholdPaise: z
      .number()
      .int()
      .min(0, 'Enter a threshold of ₹0 or more.')
      .max(
        VENDOR_QUOTE_THRESHOLD_MAX_PAISE,
        'Use a threshold up to ₹100 crore.',
      ),
    quotesAboveThreshold: z
      .number()
      .int()
      .min(VENDOR_QUOTES_MIN, 'Ask for 1 to 5 quotes.')
      .max(VENDOR_QUOTES_MAX, 'Ask for 1 to 5 quotes.'),
    approvalsRequired: z
      .number()
      .int()
      .min(VENDOR_APPROVALS_MIN, 'Use 0 to 5 approvals.')
      .max(VENDOR_APPROVALS_MAX, 'Use 0 to 5 approvals.'),
  })
  .strict();

export const vendorInputSchema = z
  .object({
    vendorId: z.uuid().nullable(),
    name: requiredText(120, 'Enter the vendor name.'),
    category: requiredText(60, 'Enter a category, for example Plumbing.'),
    contactPerson: optionalText(120),
    phone: optionalText(20).refine(
      (value) => value === null || VENDOR_PHONE_PATTERN.test(value),
      'Enter a valid phone number.',
    ),
    email: optionalText(254).refine(
      (value) => value === null || VENDOR_EMAIL_PATTERN.test(value),
      'Enter a valid email address.',
    ),
    gstin: z
      .string()
      .max(20)
      .nullable()
      .transform((value) => (value ? normalizeGstin(value) || null : null))
      .refine(
        (value) => value === null || GSTIN_PATTERN.test(value),
        'Enter a 15-character GSTIN such as 27ABCDE1234F1Z5.',
      ),
    pan: z
      .string()
      .max(10)
      .nullable()
      .transform((value) => (value ? normalizeVendorPan(value) || null : null))
      .refine(
        (value) => value === null || VENDOR_PAN_PATTERN.test(value),
        'Enter a valid 10-character PAN.',
      ),
    paymentTermsDays: z.number().int().min(0).max(365).nullable(),
    onboardedDate: z
      .union([z.literal(''), z.iso.date(), z.null()])
      .transform((value) => value || null),
    notes: optionalText(1000),
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid().nullable(),
  })
  .strict()
  .refine(
    (input) => (input.vendorId === null) === (input.expectedVersion === null),
    { path: ['expectedVersion'], message: 'Refresh the vendor before saving.' },
  );

export const vendorBlacklistInputSchema = z
  .object({
    vendorId: z.uuid(),
    blacklisted: z.boolean(),
    reason: requiredText(500, 'Enter a reason for this change.'),
    expectedVersion: version,
  })
  .strict();

export const vendorActiveInputSchema = z
  .object({
    vendorId: z.uuid(),
    active: z.boolean(),
    expectedVersion: version,
  })
  .strict();

export const vendorUploadInputSchema = z
  .object({
    contentType: vendorFileContentTypeSchema,
    sizeBytes: z.number().int().min(1).max(MAX_FILE_BYTES),
  })
  .strict();

export const vendorDocumentInputSchema = z
  .object({
    vendorId: z.uuid(),
    title: requiredText(120, 'Enter a document title.'),
    path: vendorFilePathSchema,
    clientRequestId: z.uuid(),
  })
  .strict();

export const vendorDocumentArchiveInputSchema = z
  .object({ documentId: z.uuid() })
  .strict();

export const vendorFileInputSchema = z
  .object({ path: vendorFilePathSchema })
  .strict();

export const vendorRatingInputSchema = z
  .object({
    vendorId: z.uuid(),
    stars: z.number().int().min(1, 'Choose 1 to 5 stars.').max(5),
    comment: optionalText(500),
  })
  .strict();

export const vendorRequestInputSchema = z
  .object({
    purchaseRequestId: z.uuid().nullable(),
    title: requiredText(120, 'Enter what you want to buy.'),
    description: optionalText(2000),
    category: optionalText(60),
    estimatedAmountPaise: paise,
    expectedVersion: version.nullable(),
    clientRequestId: z.uuid().nullable(),
  })
  .strict()
  .refine(
    (input) =>
      (input.purchaseRequestId === null) === (input.expectedVersion === null),
    {
      path: ['expectedVersion'],
      message: 'Refresh the request before saving.',
    },
  );

export const vendorQuoteInputSchema = z
  .object({
    purchaseRequestId: z.uuid(),
    vendorId: z.uuid('Choose a vendor.'),
    amountPaise: paise,
    note: optionalText(500),
    filePath: vendorFilePathSchema.nullable(),
    clientRequestId: z.uuid(),
  })
  .strict();

export const vendorQuoteRemoveInputSchema = z
  .object({ quoteId: z.uuid() })
  .strict();

export const vendorQuoteSelectInputSchema = z
  .object({
    purchaseRequestId: z.uuid(),
    quoteId: z.uuid(),
    expectedVersion: version,
  })
  .strict();

export const vendorQuoteOverrideInputSchema = z
  .object({
    purchaseRequestId: z.uuid(),
    reason: optionalText(500).refine(
      (value) => value === null || value.length >= 5,
      'Explain the override in at least 5 characters.',
    ),
    expectedVersion: version,
  })
  .strict();

export const vendorRequestSubmitInputSchema = z
  .object({ purchaseRequestId: z.uuid(), expectedVersion: version })
  .strict();

export const vendorRequestDecisionInputSchema = z
  .object({ purchaseRequestId: z.uuid() })
  .strict();

export const vendorRequestRejectInputSchema = z
  .object({
    purchaseRequestId: z.uuid(),
    reason: requiredText(500, 'Give a reason for rejecting.'),
  })
  .strict();

export const vendorRequestCancelInputSchema = z
  .object({ purchaseRequestId: z.uuid(), reason: optionalText(500) })
  .strict();
