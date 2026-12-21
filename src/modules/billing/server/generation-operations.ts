// Authorize billing setup and keep configuration changes atomic and validated.
import 'server-only';
import { z } from 'zod';
import { ValidationError } from '../../../core/errors';

import { publicEnvironment } from '../../../core/config/public-env';

import { sendNotificationPushesForRequest } from '../../../core/privileged/notification-delivery';

import { billingRpc as rpc } from './queries';
import {
  billingBillDetailsSchema,
  billingBillSchema,
  billingLedgerEntrySchema,
  billingSettingsSchema,
  chargeTypeSchema,
  DEFAULT_BILLING_SETTINGS,
} from '../schemas/validation';
import {
  billingGenerationResultSchema,
  billingGenerationCompletionSchema,
  billingPreviewInputSchema,
  billingPreviewSchema,
} from '../schemas/generation-validation';
import {
  billingDashboardInputSchema,
  billingReportSummarySchema,
} from '../schemas/report-validation';
import { formatBillingDate, formatBillingPeriod, formatRupees } from './format';

import { getContext, parseInput } from './service-helpers';
import { getBillingMaintenanceBreakdown } from './schedule-operations';
export async function getBillingReportSummary(input: unknown) {
  const { context, societyId } = await getContext('billing:charges:read');
  const range = parseInput(billingDashboardInputSchema, input);
  return rpc(
    context,
    'billing_report_summary',
    {
      p_society_id: societyId,
      p_from: range.from,
      p_to: range.to,
    },
    billingReportSummarySchema,
  );
}

export async function previewBillingBills(input: unknown) {
  const { context, societyId } = await getContext('billing:bills:manage', true);
  const parsed = parseInput(billingPreviewInputSchema, input);
  return rpc(
    context,
    'billing_bills_preview',
    {
      p_society_id: societyId,
      p_period_start: parsed.period_start,
      p_unit_ids: parsed.unit_ids,
      p_charge_type_ids: parsed.charge_type_ids,
      p_custom_amounts: parsed.custom_amounts,
    },
    billingPreviewSchema,
  );
}

export async function getBillingGeneratorOptions() {
  const { context, societyId } = await getContext('billing:bills:manage', true);
  const [charges, unitsResult, settingsResult] = await Promise.all([
    rpc(
      context,
      'billing_charges_list',
      { p_society_id: societyId },
      z.array(chargeTypeSchema),
    ),
    context.db
      .from('units')
      .select('id,number,area_sqft')
      .eq('society_id', societyId)
      .eq('active', true)
      .order('number'),
    context.db
      .from('module_configs')
      .select('settings')
      .eq('society_id', societyId)
      .eq('module_key', 'billing')
      .single(),
  ]);
  if (unitsResult.error || settingsResult.error) {
    throw new Error('Billing generation options could not be loaded.');
  }
  const settings = {
    ...DEFAULT_BILLING_SETTINGS,
    ...billingSettingsSchema.parse(settingsResult.data.settings),
  };
  return {
    charges: charges.filter((charge) => charge.active),
    units: (unitsResult.data ?? []).map((unit) => ({
      id: unit.id,
      number: unit.number,
      areaSqft: unit.area_sqft === null ? null : String(unit.area_sqft),
    })),
    rounding: settings.rounding,
  };
}

export async function generateBillingBills(
  input: unknown,
  previewHash: string,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'billing:bills:manage',
    true,
    requestId,
  );
  const parsed = parseInput(billingPreviewInputSchema, input);
  const hash = parseInput(z.string().regex(/^[a-f0-9]{32}$/), previewHash);
  const result = await rpc(
    context,
    'billing_bills_generate',
    {
      p_society_id: societyId,
      p_period_start: parsed.period_start,
      p_unit_ids: parsed.unit_ids,
      p_charge_type_ids: parsed.charge_type_ids,
      p_custom_amounts: parsed.custom_amounts,
      p_preview_hash: hash,
      p_request_id: context.requestId,
    },
    billingGenerationResultSchema,
  );
  await sendNotificationPushesForRequest(context.requestId);
  return result;
}

export async function getBillingGenerationCompletion(jobId: string) {
  const id = parseInput(z.uuid(), jobId);
  const { context, societyId } = await getContext('billing:bills:manage');
  const { data, error } = await context.db
    .from('jobs')
    .select('id,status,summary')
    .eq('id', id)
    .eq('society_id', societyId)
    .eq('type', 'bill_generation')
    .maybeSingle();
  if (error) {
    throw new Error('The bill generation result could not be loaded.', {
      cause: error,
    });
  }
  if (!data || data.status !== 'succeeded') return null;
  return parseInput(billingGenerationCompletionSchema, {
    id: data.id,
    ...(typeof data.summary === 'object' && data.summary !== null
      ? data.summary
      : {}),
  });
}

export async function listBillingBills(page: number, pageSize: number) {
  const { context, societyId } = await getContext('billing:bills:read');
  if (!Number.isInteger(page) || page < 1)
    throw new ValidationError({ page: 'Choose a valid bill page.' });
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100)
    throw new ValidationError({ pageSize: 'Choose a valid page size.' });
  return rpc(
    context,
    'billing_bills_list',
    {
      p_society_id: societyId,
      p_limit: pageSize,
      p_offset: (page - 1) * pageSize,
    },
    z.array(billingBillSchema),
  );
}

const billShareInputSchema = z.object({
  billId: z.uuid(),
  channel: z.enum(['native', 'whatsapp', 'email']),
});

export async function recordBillShare(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:bills:read',
    true,
    requestId,
  );
  const share = parseInput(billShareInputSchema, input);
  const billId = await rpc(
    context,
    'billing_bill_share_start',
    {
      p_society_id: societyId,
      p_bill_id: share.billId,
      p_channel: share.channel,
      p_request_id: context.requestId,
    },
    z.uuid(),
  );
  const bill = await rpc(
    context,
    'billing_bill_get',
    { p_society_id: societyId, p_bill_id: billId },
    billingBillDetailsSchema,
  );
  const url = new URL('/login', publicEnvironment.NEXT_PUBLIC_APP_URL);
  url.searchParams.set('next', `/bills/${bill.id}`);
  const text = [
    `${bill.society_name} bill for ${bill.unit_label} ${bill.unit_number}.`,
    `Bill month: ${formatBillingPeriod(bill.period_start)}`,
    `Amount: ${formatRupees(bill.total_paise)}`,
    `Due date: ${formatBillingDate(bill.due_date)}`,
    `View bill (sign-in required): ${url.toString()}`,
  ].join('\n');
  return { bill_id: bill.id, text, url: url.toString() };
}

export async function getBillingBill(billId: string) {
  const { context, societyId } = await getContext('billing:bills:read');
  const id = parseInput(z.uuid(), billId);
  const bill = await rpc(
    context,
    'billing_bill_get',
    { p_society_id: societyId, p_bill_id: id },
    billingBillDetailsSchema,
  );
  return {
    ...bill,
    maintenance_breakdown: await getBillingMaintenanceBreakdown(id),
  };
}

export async function getBillingLedger(unitId: string) {
  const { context, societyId } = await getContext('billing:ledger:read');
  const id = parseInput(z.uuid(), unitId);
  return rpc(
    context,
    'billing_ledger_get',
    { p_society_id: societyId, p_unit_id: id },
    z.array(billingLedgerEntrySchema),
  );
}
