// Validate vendor workspace, detail and purchase-request database read models.
import { z } from 'zod';
import {
  VENDOR_EXPENSE_DRAFT_STATUSES,
  VENDOR_REQUEST_STATUSES,
  VENDOR_QUOTES_MAX,
  VENDOR_QUOTES_MIN,
  paise,
  timestamp,
  vendorFileContentTypeSchema,
  vendorFilePathSchema,
  version,
} from './common';

export const vendorQuoteRuleSchema = z
  .object({
    basis_amount_paise: paise,
    threshold_paise: z.number().int().min(0),
    quote_count: z.number().int().min(0),
    quotes_required: z
      .number()
      .int()
      .min(VENDOR_QUOTES_MIN)
      .max(VENDOR_QUOTES_MAX),
    overridden: z.boolean(),
    met: z.boolean(),
  })
  .strict();

const settingsSchema = z
  .object({
    quote_threshold_paise: z.number().int().min(0),
    quotes_above_threshold: z.number().int().min(1).max(5),
    approvals_required: z.number().int().min(0).max(5),
  })
  .strict();
const statusSchema = z.enum(VENDOR_REQUEST_STATUSES);
const ratingAverage = z.number().min(1).max(5).nullable();

export const vendorWorkspaceSchema = z
  .object({
    can_manage: z.boolean(),
    expense_enabled: z.boolean(),
    settings: settingsSchema,
    vendors: z.array(
      z
        .object({
          id: z.uuid(),
          name: z.string(),
          category: z.string(),
          contact_person: z.string().nullable(),
          phone: z.string().nullable(),
          email: z.string().nullable(),
          gstin: z.string().nullable(),
          pan: z.string().nullable(),
          payment_terms_days: z.number().int().min(0).max(365).nullable(),
          onboarded_date: z.iso.date().nullable(),
          blacklisted: z.boolean(),
          blacklist_reason: z.string().nullable(),
          active: z.boolean(),
          version,
          rating_average: ratingAverage,
          rating_count: z.number().int().min(0),
        })
        .strict(),
    ),
    requests: z.array(
      z
        .object({
          id: z.uuid(),
          title: z.string(),
          category: z.string().nullable(),
          status: statusSchema,
          estimated_amount_paise: paise,
          selected_amount_paise: paise.nullable(),
          selected_vendor_name: z.string().nullable(),
          rule: vendorQuoteRuleSchema,
          approvals: z.number().int().min(0),
          approvals_required: z.number().int().min(0).max(5),
          created_by_name: z.string().nullable(),
          mine: z.boolean(),
          created_at: timestamp,
          submitted_at: timestamp.nullable(),
          decided_at: timestamp.nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export type VendorWorkspace = z.infer<typeof vendorWorkspaceSchema>;

export const vendorDetailSchema = z
  .object({
    can_manage: z.boolean(),
    vendor: z
      .object({
        id: z.uuid(),
        name: z.string(),
        category: z.string(),
        contact_person: z.string().nullable(),
        phone: z.string().nullable(),
        email: z.string().nullable(),
        gstin: z.string().nullable(),
        pan: z.string().nullable(),
        payment_terms_days: z.number().int().min(0).max(365).nullable(),
        onboarded_date: z.iso.date().nullable(),
        blacklisted: z.boolean(),
        blacklist_reason: z.string().nullable(),
        notes: z.string().nullable(),
        active: z.boolean(),
        version,
        created_at: timestamp,
      })
      .strict(),
    rating_average: ratingAverage,
    rating_count: z.number().int().min(0),
    my_rating: z
      .object({
        stars: z.number().int().min(1).max(5),
        comment: z.string().nullable(),
      })
      .strict()
      .nullable(),
    ratings: z.array(
      z
        .object({
          id: z.uuid(),
          stars: z.number().int().min(1).max(5),
          comment: z.string().nullable(),
          rater_name: z.string().nullable(),
          mine: z.boolean(),
          updated_at: timestamp,
        })
        .strict(),
    ),
    documents: z.array(
      z
        .object({
          id: z.uuid(),
          title: z.string(),
          path: vendorFilePathSchema,
          content_type: vendorFileContentTypeSchema,
          size_bytes: z.number().int().min(1),
          archived_at: timestamp.nullable(),
          created_at: timestamp,
        })
        .strict(),
    ),
    quotes: z.array(
      z
        .object({
          id: z.uuid(),
          request_id: z.uuid(),
          request_title: z.string(),
          request_status: statusSchema,
          amount_paise: paise,
          selected: z.boolean(),
          created_at: timestamp,
        })
        .strict(),
    ),
  })
  .strict();
export type VendorDetail = z.infer<typeof vendorDetailSchema>;

export const vendorRequestDetailSchema = z
  .object({
    request: z
      .object({
        id: z.uuid(),
        title: z.string(),
        description: z.string().nullable(),
        category: z.string().nullable(),
        status: statusSchema,
        estimated_amount_paise: paise,
        selected_quote_id: z.uuid().nullable(),
        version,
        created_by_name: z.string().nullable(),
        created_at: timestamp,
        submitted_at: timestamp.nullable(),
        decided_by_name: z.string().nullable(),
        decided_at: timestamp.nullable(),
        rejection_reason: z.string().nullable(),
        cancelled_by_name: z.string().nullable(),
        cancelled_at: timestamp.nullable(),
        cancel_reason: z.string().nullable(),
        quote_override_reason: z.string().nullable(),
        quote_override_by_name: z.string().nullable(),
        quote_override_at: timestamp.nullable(),
        expense_id: z.uuid().nullable(),
        expense_draft_status: z.enum(VENDOR_EXPENSE_DRAFT_STATUSES).nullable(),
        expense_status: z
          .enum(['pending_approval', 'posted', 'rejected'])
          .nullable(),
      })
      .strict(),
    rule: vendorQuoteRuleSchema,
    approvals_required: z.number().int().min(0).max(5),
    expense_enabled: z.boolean(),
    quotes: z.array(
      z
        .object({
          id: z.uuid(),
          vendor_id: z.uuid(),
          vendor_name: z.string(),
          blacklisted: z.boolean(),
          blacklist_reason: z.string().nullable(),
          amount_paise: paise,
          note: z.string().nullable(),
          file_path: vendorFilePathSchema.nullable(),
          file_content_type: vendorFileContentTypeSchema.nullable(),
          selected: z.boolean(),
          created_by_name: z.string().nullable(),
          created_at: timestamp,
        })
        .strict(),
    ),
    approvals: z.array(
      z
        .object({
          approver_name: z.string().nullable(),
          approver_role: z.enum(['admin', 'committee']),
          created_at: timestamp,
        })
        .strict(),
    ),
    vendors: z.array(
      z
        .object({
          id: z.uuid(),
          name: z.string(),
          blacklisted: z.boolean(),
          blacklist_reason: z.string().nullable(),
        })
        .strict(),
    ),
    can_edit: z.boolean(),
    can_override: z.boolean(),
    can_approve: z.boolean(),
    can_reject: z.boolean(),
    can_cancel: z.boolean(),
    can_retry_expense: z.boolean(),
    approval_blocked_reason: z.string().nullable(),
    is_requester: z.boolean(),
    approved_by_me: z.boolean(),
  })
  .strict();
export type VendorRequestDetail = z.infer<typeof vendorRequestDetailSchema>;

export const vendorApproveResultSchema = z
  .object({
    status: z.enum(['submitted', 'approved']),
    approvals: z.number().int().min(1),
    approvals_required: z.number().int().min(0).max(5),
    expense_draft_status: z.enum(VENDOR_EXPENSE_DRAFT_STATUSES).nullable(),
  })
  .strict();

export const vendorExpenseDraftStatusSchema = z.enum(
  VENDOR_EXPENSE_DRAFT_STATUSES,
);

export const vendorFileIssueSchema = z
  .object({
    path: vendorFilePathSchema,
    file_name: z.string().min(1).max(110),
    content_type: vendorFileContentTypeSchema,
  })
  .strict();

// P47 registers: contracts, agency staff-day checks, work orders, bills owed and summary.
