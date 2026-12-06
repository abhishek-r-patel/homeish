// Validate Billing dashboards, reports, exports and receipts.

import { z } from 'zod';
import { MAX_MONEY_PAISE } from './validation';

const timestamp = z.iso.datetime({ offset: true });
const moneyPaiseSchema = z.number().int().positive().max(MAX_MONEY_PAISE);
const paiseText = z.string().regex(/^\d+$/);
const dateRangeSchema = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .strict()
  .refine((range) => range.from <= range.to, {
    message: 'The start date must be on or before the end date.',
    path: ['to'],
  });
export const billingDashboardInputSchema = dateRangeSchema;

export const BILLING_REPORTS = [
  'dues_by_unit',
  'collections',
  'defaulters',
  'collections_by_mode',
  'block_totals',
  'bill_status',
  'unapplied_credit',
] as const;

const reportCount = z.number().int().nonnegative();
export const billingReportSummarySchema = z.object({
  collections_by_mode: z.array(
    z.object({
      mode: z.enum(['upi', 'cash', 'cheque', 'bank_transfer']),
      payment_count: reportCount,
      amount_paise: paiseText,
    }),
  ),
  block_totals: z.array(
    z.object({
      block_id: z.uuid().nullable(),
      block_name: z.string().nullable(),
      billed_paise: paiseText,
      collected_paise: paiseText,
      outstanding_paise: paiseText,
    }),
  ),
  status_summary: z.array(
    z.object({
      status: z.enum([
        'due',
        'partially_paid',
        'overdue',
        'paid',
        'waived',
        'cancelled',
      ]),
      bill_count: reportCount,
      total_paise: paiseText,
      outstanding_paise: paiseText,
    }),
  ),
  unapplied_credit_paise: paiseText,
  credit_as_of: z.iso.date(),
});

export const billingReportExportInputSchema = z
  .object({
    report: z.enum(BILLING_REPORTS),
    from: z.iso.date(),
    to: z.iso.date(),
  })
  .strict()
  .refine((range) => range.from <= range.to, {
    message: 'The start date must be on or before the end date.',
    path: ['to'],
  });

export const billingDashboardSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  bill_count: z.number().int().nonnegative(),
  billed_paise: paiseText,
  collected_paise: paiseText,
  waived_paise: paiseText,
  outstanding_paise: paiseText,
  received_paise: paiseText,
  collection_percent: z.number().min(0).max(100).nullable(),
  top_defaulters: z.array(
    z.object({
      rank: z.number().int().positive(),
      unit_id: z.uuid(),
      unit_number: z.string(),
      overdue_bill_count: z.number().int().positive(),
      oldest_due_date: z.iso.date(),
      overdue_paise: paiseText,
    }),
  ),
});

export const billingReportJobSchema = z.object({
  job_id: z.uuid(),
  report: z.enum(BILLING_REPORTS),
  row_count: z.number().int().nonnegative(),
});

export const exportJobSchema = z.object({
  id: z.uuid(),
  society_id: z.uuid(),
  created_at: timestamp,
  summary: z.object({
    module: z.literal('billing'),
    report: z.enum(BILLING_REPORTS),
    from: z.iso.date(),
    to: z.iso.date(),
    row_count: z.number().int().nonnegative(),
    columns: z.array(z.string()),
    rows: z.array(z.array(z.union([z.string(), z.number(), z.null()]))),
  }),
});

export const billingReceiptSchema = z.object({
  payment_id: z.uuid(),
  receipt_no: z.string().regex(/^R-\d{4}-\d{6}$/),
  amount_paise: moneyPaiseSchema,
  mode: z.enum(['upi', 'cash', 'cheque', 'bank_transfer']),
  source: z.enum(['resident_submitted', 'admin_recorded']),
  reference: z.string().nullable(),
  paid_on: z.iso.date(),
  confirmed_at: timestamp,
  unit_id: z.uuid(),
  unit_number: z.string(),
  unit_label: z.string(),
  society_name: z.string(),
  society_address: z.string(),
  timezone: z.string(),
  payer_name: z.string().nullable(),
  confirmed_by_name: z.string().nullable(),
  allocations: z.array(
    z.object({
      bill_id: z.uuid(),
      title: z.string(),
      period_start: z.iso.date(),
      due_date: z.iso.date(),
      amount_paise: moneyPaiseSchema,
    }),
  ),
});

export type BillingDashboard = z.infer<typeof billingDashboardSchema>;
export type BillingReceipt = z.infer<typeof billingReceiptSchema>;
export type BillingReport = (typeof BILLING_REPORTS)[number];
export type ExportJob = z.infer<typeof exportJobSchema>;
