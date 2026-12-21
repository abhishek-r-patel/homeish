// Validate vendor contract, staff-check, work-order, bill and summary reads.
import { z } from 'zod';
import {
  paise,
  timestamp,
  vendorFileContentTypeSchema,
  vendorFilePathSchema,
  version,
} from './common';
import {
  VENDOR_CONTRACT_STATUSES,
  VENDOR_PAYMENT_FREQUENCIES,
  VENDOR_WORK_ORDER_STATUSES,
  amountOrZero,
} from './register-common';

const ratingAverage = z.number().min(1).max(5).nullable();

const vendorContractRowSchema = z.object({
  id: z.uuid(),
  vendor_id: z.uuid(),
  vendor_name: z.string(),
  scope: z.string(),
  start_date: z.iso.date(),
  end_date: z.iso.date(),
  annual_value_paise: amountOrZero,
  payment_frequency: z.enum(VENDOR_PAYMENT_FREQUENCIES),
  auto_renew: z.boolean(),
  notice_days: z.number().int().min(0).max(365).nullable(),
  notice_deadline: z.iso.date(),
  document_path: vendorFilePathSchema.nullable(),
  document_content_type: vendorFileContentTypeSchema.nullable(),
  document_size_bytes: z.number().int().min(1).nullable(),
  default_sanctioned_days: z.number().int().min(1).max(31).nullable(),
  deduction_per_day_paise: paise.nullable(),
  predecessor_id: z.uuid().nullable(),
  successor_id: z.uuid().nullable(),
  terminated_on: z.iso.date().nullable(),
  termination_reason: z.string().nullable(),
  terminated_by_name: z.string().nullable(),
  terminated_at: timestamp.nullable(),
  status: z.enum(VENDOR_CONTRACT_STATUSES),
  version,
  created_at: timestamp,
  created_by_name: z.string().nullable(),
  updated_at: timestamp,
  updated_by_name: z.string().nullable(),
});

export const vendorContractsSchema = z.object({
  today: z.iso.date(),
  can_manage: z.boolean(),
  settings: z.object({
    due_soon_days: z.number().int().min(1),
    urgent_days: z.number().int().min(1),
  }),
  contracts: z.array(vendorContractRowSchema),
  amc_contracts: z.array(
    z.object({
      id: z.uuid(),
      asset_label: z.string(),
      vendor_name: z.string(),
      start_date: z.iso.date(),
      end_date: z.iso.date(),
      status: z.enum(VENDOR_CONTRACT_STATUSES),
      successor_id: z.uuid().nullable(),
    }),
  ),
});
export type VendorContracts = z.infer<typeof vendorContractsSchema>;
export type VendorContract = VendorContracts['contracts'][number];

export const vendorStaffDayChecksSchema = z.object({
  can_manage: z.boolean(),
  checks: z.array(
    z.object({
      id: z.uuid(),
      contract_id: z.uuid(),
      contract_scope: z.string(),
      vendor_id: z.uuid(),
      vendor_name: z.string(),
      month: z.iso.date(),
      sanctioned_days: z.number().int().min(1).max(31),
      actual_days: z.number().int().min(0).max(31),
      contracted_amount_paise: amountOrZero,
      rate_paise: paise.nullable(),
      manual_deduction_paise: paise.nullable(),
      manual_deduction_reason: z.string().nullable(),
      bill_raised_paise: amountOrZero.nullable(),
      shortfall_days: z.number().int().min(0),
      deduction_paise: amountOrZero,
      payable_paise: amountOrZero,
      variance_paise: z.number().int().nullable(),
      flagged: z.boolean(),
      version,
      created_at: timestamp,
      updated_at: timestamp,
      updated_by_name: z.string().nullable(),
    }),
  ),
});
export type VendorStaffDayChecks = z.infer<typeof vendorStaffDayChecksSchema>;
export type VendorStaffDayCheck = VendorStaffDayChecks['checks'][number];

export const vendorAttendanceComparisonSchema = z.object({
  contract_id: z.uuid(),
  contract_scope: z.string(),
  month: z.iso.date(),
  comparison_basis: z.enum(['worker_day', 'attended_shift']),
  worker_days: z.number().int().nonnegative(),
  attended_shifts: z.number().int().nonnegative(),
  selected_actual: z.number().int().nonnegative(),
  known_actual_hours: z.number().nonnegative(),
  unknown_hour_shifts: z.number().int().nonnegative(),
  agency_check_id: z.uuid().nullable(),
  agency_actual_days: z.number().int().nonnegative().nullable(),
  comparison_only: z.literal(true),
});
export type VendorAttendanceComparison = z.infer<
  typeof vendorAttendanceComparisonSchema
>;

export const vendorWorkOrdersSchema = z.object({
  today: z.iso.date(),
  can_manage: z.boolean(),
  work_orders: z.array(
    z.object({
      id: z.uuid(),
      number: z.string(),
      purchase_request_id: z.uuid(),
      request_title: z.string(),
      vendor_id: z.uuid(),
      vendor_name: z.string(),
      description: z.string(),
      value_paise: paise,
      issued_on: z.iso.date(),
      due_on: z.iso.date().nullable(),
      completed_on: z.iso.date().nullable(),
      status: z.enum(VENDOR_WORK_ORDER_STATUSES),
      cancel_reason: z.string().nullable(),
      cancelled_at: timestamp.nullable(),
      cancelled_by_name: z.string().nullable(),
      days_open: z.number().int().min(0).nullable(),
      delay_days: z.number().int().min(0).nullable(),
      version,
      created_at: timestamp,
      created_by_name: z.string().nullable(),
      updated_at: timestamp,
      itemisation_state: z.enum(['legacy_unitemised', 'draft', 'confirmed']),
      line_set_id: z.uuid(),
      line_set_revision: z.number().int().positive(),
      order_lines: z.array(
        z.object({
          id: z.uuid(),
          ordinal: z.number().int().positive(),
          kind: z.enum(['goods', 'service']),
          description: z.string(),
          unit: z.string(),
          quantity_thousandths: z.number().int().positive(),
          amount_paise: paise,
          accepted_thousandths: z.number().int().nonnegative(),
          rejected_thousandths: z.number().int().nonnegative(),
          pending_thousandths: z.number().int().nonnegative(),
          receipt_events: z.array(z.record(z.string(), z.unknown())),
        }),
      ),
    }),
  ),
  approved_requests: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      vendor_id: z.uuid(),
      vendor_name: z.string(),
      amount_paise: paise,
    }),
  ),
});
export type VendorWorkOrders = z.infer<typeof vendorWorkOrdersSchema>;
export type VendorWorkOrder = VendorWorkOrders['work_orders'][number];

export const vendorBillsSchema = z.object({
  today: z.iso.date(),
  can_manage: z.boolean(),
  bills: z.array(
    z.object({
      id: z.uuid(),
      vendor_id: z.uuid(),
      vendor_name: z.string(),
      invoice_number: z.string(),
      invoice_date: z.iso.date(),
      amount_paise: paise,
      effective_terms_days: z.number().int().min(0).max(365),
      due_date: z.iso.date(),
      paid_paise: amountOrZero,
      outstanding_paise: z.number().int(),
      payment_status: z.enum(['pending', 'partly_paid', 'paid']),
      due_state: z.enum(['overdue', 'due_soon']).nullable(),
      cancelled_at: timestamp.nullable(),
      cancel_reason: z.string().nullable(),
      cancelled_by_name: z.string().nullable(),
      version,
      created_at: timestamp,
      created_by_name: z.string().nullable(),
      updated_at: timestamp,
      payments: z.array(
        z.object({
          id: z.uuid(),
          entry_id: z.uuid(),
          amount_paise: paise,
          counting: z.boolean(),
          unlinked_at: timestamp.nullable(),
          unlink_reason: z.string().nullable(),
          unlinked_by_name: z.string().nullable(),
          entry_date: z.iso.date(),
          payee: z.string().nullable(),
          reference: z.string().nullable(),
          entry_amount_paise: paise,
          created_at: timestamp,
        }),
      ),
    }),
  ),
  linkable_entries: z.array(
    z.object({
      id: z.uuid(),
      entry_date: z.iso.date(),
      amount_paise: paise,
      unlinked_paise: paise,
      payee: z.string().nullable(),
      reference: z.string().nullable(),
      description: z.string().nullable(),
    }),
  ),
});
export type VendorBills = z.infer<typeof vendorBillsSchema>;
export type VendorBill = VendorBills['bills'][number];

export const vendorSummarySchema = z.object({
  vendor_id: z.uuid().nullable(),
  active_vendors: z.number().int().min(0).nullable(),
  active_contract_value_paise: z.number().int().min(0),
  renewals_due: z.number().int().min(0),
  renewals_due_general: z.number().int().min(0),
  renewals_due_amc: z.number().int().min(0),
  rating_average: ratingAverage,
  rating_count: z.number().int().min(0),
  open_work_orders: z.number().int().min(0),
  overdue_amc_services: z.number().int().min(0),
  bills_owed_paise: z.number().int().min(0),
  bills_owed_count: z.number().int().min(0),
});
export type VendorSummary = z.infer<typeof vendorSummarySchema>;
