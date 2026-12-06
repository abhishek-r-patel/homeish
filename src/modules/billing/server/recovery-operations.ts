// Authorize billing setup and keep configuration changes atomic and validated.
import 'server-only';
import { z } from 'zod';

import { sendNotificationPushesForRequest } from '../../../core/privileged/notification-delivery';

import { billingRpc as rpc } from './queries';
import {
  billingFineInputSchema,
  billingWaiveInputSchema,
} from '../schemas/payment-validation';
import {
  billingCollectionEfficiencyInputSchema,
  billingCollectionEfficiencySchema,
  billingPaymentPlanBillOptionSchema,
  billingPaymentPlanCancelInputSchema,
  billingPaymentPlanCancelResultSchema,
  billingPaymentPlanInputSchema,
  billingPaymentPlanSaveResultSchema,
  billingPaymentPlanSchema,
  billingRecoveryActionInputSchema,
  billingRecoveryActionSaveResultSchema,
  billingRecoveryActionsSchema,
} from '../schemas/recovery-validation';
import {
  billingDashboardInputSchema,
  billingDashboardSchema,
  billingReportExportInputSchema,
  billingReportJobSchema,
  exportJobSchema,
} from '../schemas/report-validation';

import { getContext, parseInput } from './service-helpers';
import { billingBillMutationSchema } from './payment-operations';
export async function addBillingFine(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:bills:manage',
    true,
    requestId,
  );
  const parsed = parseInput(billingFineInputSchema, input);
  const result = await rpc(
    context,
    'billing_fine_add',
    {
      p_society_id: societyId,
      p_unit_id: parsed.unit_id,
      p_amount_paise: parsed.amount_paise,
      p_reason: parsed.reason,
      p_fine_date: parsed.fine_date,
      p_request_id: context.requestId,
    },
    billingBillMutationSchema,
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function waiveBillingBill(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:bills:manage',
    true,
    requestId,
  );
  const parsed = parseInput(billingWaiveInputSchema, input);
  const result = await rpc(
    context,
    'billing_bill_waive',
    {
      p_society_id: societyId,
      p_bill_id: parsed.bill_id,
      p_amount_paise: parsed.amount_paise,
      p_reason: parsed.reason,
      p_cancel: parsed.cancel,
      p_request_id: context.requestId,
    },
    billingBillMutationSchema,
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function getBillingDashboard(input: unknown) {
  const { context, societyId } = await getContext('billing:charges:read');
  const range = parseInput(billingDashboardInputSchema, input);
  return rpc(
    context,
    'billing_dashboard',
    { p_society_id: societyId, p_from: range.from, p_to: range.to },
    billingDashboardSchema,
  );
}

export async function listBillingPaymentPlans() {
  const { context, societyId } = await getContext('billing:charges:read');
  return rpc(
    context,
    'billing_payment_plans_list',
    { p_society_id: societyId },
    z.array(billingPaymentPlanSchema),
  );
}

export async function listBillingPaymentPlanBills() {
  const { context, societyId } = await getContext(
    'billing:charges:manage',
    true,
  );
  return rpc(
    context,
    'billing_payment_plan_open_bills',
    { p_society_id: societyId },
    z.array(billingPaymentPlanBillOptionSchema),
  );
}

export async function saveBillingPaymentPlan(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'billing:charges:manage',
    true,
    requestId,
  );
  const parsed = parseInput(billingPaymentPlanInputSchema, input);
  return rpc(
    context,
    'billing_payment_plan_save',
    {
      p_society_id: societyId,
      ...parsed,
      p_request_id: context.requestId,
    },
    billingPaymentPlanSaveResultSchema,
  );
}

export async function cancelBillingPaymentPlan(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'billing:charges:manage',
    true,
    requestId,
  );
  const parsed = parseInput(billingPaymentPlanCancelInputSchema, input);
  return rpc(
    context,
    'billing_payment_plan_cancel',
    {
      p_society_id: societyId,
      ...parsed,
      p_request_id: context.requestId,
    },
    billingPaymentPlanCancelResultSchema,
  );
}

export async function listBillingRecoveryActions() {
  const { context, societyId } = await getContext('billing:charges:read');
  return rpc(
    context,
    'billing_recovery_actions_list',
    { p_society_id: societyId },
    billingRecoveryActionsSchema,
  );
}

export async function saveBillingRecoveryAction(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'billing:charges:manage',
    true,
    requestId,
  );
  const parsed = parseInput(billingRecoveryActionInputSchema, input);
  return rpc(
    context,
    'billing_recovery_action_save',
    {
      p_society_id: societyId,
      ...parsed,
      p_request_id: context.requestId,
    },
    billingRecoveryActionSaveResultSchema,
  );
}

export async function getBillingCollectionEfficiency(input: unknown) {
  const { context, societyId } = await getContext('billing:charges:read');
  const parsed = parseInput(billingCollectionEfficiencyInputSchema, input);
  return rpc(
    context,
    'billing_collection_efficiency',
    { p_society_id: societyId, ...parsed },
    billingCollectionEfficiencySchema,
  );
}

export async function exportBillingReport(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:charges:read',
    false,
    requestId,
  );
  const parsed = parseInput(billingReportExportInputSchema, input);
  return rpc(
    context,
    'billing_report_export',
    {
      p_society_id: societyId,
      p_report: parsed.report,
      p_from: parsed.from,
      p_to: parsed.to,
      p_request_id: context.requestId,
    },
    billingReportJobSchema,
  );
}

export async function getExportJob(jobId: string) {
  const { context } = await getContext('billing:charges:read');
  const id = parseInput(z.uuid(), jobId);
  return rpc(context, 'export_job_get', { p_job_id: id }, exportJobSchema);
}
