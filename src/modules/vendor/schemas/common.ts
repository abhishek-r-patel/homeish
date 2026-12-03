// Define shared vendor validation constants and field schemas.
import { z } from 'zod';
import { FILE_CONTENT_TYPES } from '../../../core/files/constraints';

export const VENDOR_QUOTES_MIN = 1;
export const VENDOR_QUOTES_MAX = 5;
export const VENDOR_APPROVALS_MIN = 0;
export const VENDOR_APPROVALS_MAX = 5;
export const VENDOR_QUOTE_THRESHOLD_MAX_PAISE = 100_000_000_000;
export const VENDOR_AMOUNT_MAX_PAISE = 999_999_999_999_999;

export const DEFAULT_VENDOR_SETTINGS = {
  quote_threshold_paise: 2_500_000,
  quotes_above_threshold: 3,
  approvals_required: 1,
} as const;

export const vendorSettingsSchema = z
  .object({
    quote_threshold_paise: z
      .number()
      .int()
      .min(0)
      .max(VENDOR_QUOTE_THRESHOLD_MAX_PAISE)
      .optional(),
    quotes_above_threshold: z
      .number()
      .int()
      .min(VENDOR_QUOTES_MIN)
      .max(VENDOR_QUOTES_MAX)
      .optional(),
    approvals_required: z
      .number()
      .int()
      .min(VENDOR_APPROVALS_MIN)
      .max(VENDOR_APPROVALS_MAX)
      .optional(),
  })
  .strict();

/** Indian GSTIN: state code, PAN, entity number, a fixed Z and a check character. */
export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const VENDOR_PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const VENDOR_PHONE_PATTERN = /^\+?[0-9][0-9 -]{4,18}[0-9]$/;
export const VENDOR_EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function normalizeGstin(value: string) {
  return value.trim().replace(/\s/g, '').toUpperCase();
}

export function isValidGstin(value: string) {
  return GSTIN_PATTERN.test(normalizeGstin(value));
}

export function normalizeVendorPan(value: string) {
  return value.trim().replace(/\s/g, '').toUpperCase();
}

export function isValidVendorPan(value: string) {
  return VENDOR_PAN_PATTERN.test(normalizeVendorPan(value));
}

export const VENDOR_REQUEST_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'rejected',
  'cancelled',
] as const;
export const VENDOR_EXPENSE_DRAFT_STATUSES = [
  'created',
  'skipped_disabled',
  'skipped_no_account',
  'skipped_no_category',
  'skipped_month_closed',
] as const;
export const VENDOR_FILE_CONTENT_TYPES = FILE_CONTENT_TYPES;
export const vendorFileContentTypeSchema = z.enum(VENDOR_FILE_CONTENT_TYPES);

const uuidPattern =
  '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
export const VENDOR_FILE_PATH_PATTERN = new RegExp(
  `^${uuidPattern}/vendors/${uuidPattern}/${uuidPattern}\\.(pdf|jpg|png)$`,
);
export const vendorFilePathSchema = z
  .string()
  .max(300)
  .regex(VENDOR_FILE_PATH_PATTERN);

export const timestamp = z.iso.datetime({ offset: true });
export const version = z.number().int().min(1).max(2_147_483_647);
export const paise = z.number().int().min(1).max(VENDOR_AMOUNT_MAX_PAISE);
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => (value ? value : null));
export const requiredText = (max: number, message: string) =>
  z.string().trim().min(1, message).max(max);
