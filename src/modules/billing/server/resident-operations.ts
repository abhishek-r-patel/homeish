// Authorize billing setup and keep configuration changes atomic and validated.
import 'server-only';
import { z } from 'zod';
import { AppError } from '../../../core/errors';

import { hasPermission } from '../../../core/permissions';

import {
  billingRpc as rpc,
  readBillingPaymentDetails,
  readResidentOutstanding,
} from './queries';
import {
  billingBillSchema,
  billingLedgerEntrySchema,
  billingSettingsSchema,
  DEFAULT_BILLING_SETTINGS,
} from '../schemas/validation';
import { billingPaymentSchema } from '../schemas/payment-validation';
import { listBillingCheques } from './cheque-operations';

import {
  getContext,
  parseInput,
  warnBillingBestEffort,
} from './service-helpers';
import { readBillingReceipt } from './payment-operations';
export async function getBillingReceipt(paymentId: string) {
  const { context, societyId } = await getContext('billing:payments:read');
  const id = parseInput(z.uuid(), paymentId);
  return readBillingReceipt(context, societyId, id);
}

export async function listBillingUnits() {
  const { context, societyId } = await getContext('billing:bills:read');
  const { data, error } = await context.db
    .from('units')
    .select('id, number')
    .eq('society_id', societyId)
    .eq('active', true)
    .order('number');
  if (error) throw new Error('Units could not be loaded.', { cause: error });
  return data;
}

export async function getResidentBilling() {
  const { context, societyId } = await getContext('billing:bills:read');
  if (!context.roles.includes('resident')) throw new AppError('FORBIDDEN');
  const { data: membership, error: membershipError } = await context.db
    .from('memberships')
    .select('id')
    .eq('society_id', societyId)
    .eq('user_id', context.userId)
    .eq('status', 'active')
    .single();
  if (membershipError) {
    throw new Error('Membership could not be loaded.', {
      cause: membershipError,
    });
  }
  const { data: occupants, error: occupantError } = await context.db
    .from('unit_occupants')
    .select('unit_id, units!inner(number)')
    .eq('society_id', societyId)
    .eq('membership_id', membership.id)
    .eq('status', 'active');
  if (occupantError) {
    throw new Error('Occupied units could not be loaded.', {
      cause: occupantError,
    });
  }
  const units = [
    ...new Map(
      occupants.map((item) => [
        item.unit_id,
        { id: item.unit_id, number: item.units.number },
      ]),
    ).values(),
  ].sort((left, right) => left.number.localeCompare(right.number));
  const unitIds = new Set(units.map((unit) => unit.id));
  const [lists, ledgers, paymentDetails, society, outstanding, cheques] =
    await Promise.all([
      rpc(
        context,
        'billing_resident_lists',
        { p_society_id: societyId },
        z.object({
          bills: z.array(billingBillSchema),
          payments: z.array(billingPaymentSchema),
        }),
      ),
      Promise.all(
        units.map(async (unit) => ({
          unitId: unit.id,
          entries: await rpc(
            context,
            'billing_ledger_get',
            { p_society_id: societyId, p_unit_id: unit.id },
            z.array(billingLedgerEntrySchema),
          ),
        })),
      ),
      readBillingPaymentDetails(context, societyId),
      context.db
        .from('societies')
        .select('timezone, unit_label')
        .eq('id', societyId)
        .single(),
      readResidentOutstanding(context),
      listBillingCheques(),
    ]);
  if (society.error) {
    throw new Error('Society details could not be loaded.', {
      cause: society.error,
    });
  }
  let qrUrl: string | null = null;
  if (paymentDetails?.qr_path) {
    const { data, error } = await context.db.storage
      .from('society-assets')
      .createSignedUrl(paymentDetails.qr_path, 300);
    if (error || !data)
      warnBillingBestEffort(context, 'billing.qr_view_failed');
    else qrUrl = data.signedUrl;
  }
  return {
    units,
    bills: lists.bills.filter((bill) => unitIds.has(bill.unit_id)),
    payments: lists.payments.filter((payment) => unitIds.has(payment.unit_id)),
    ledgers,
    outstanding,
    cheques: cheques.filter((cheque) => unitIds.has(cheque.unit_id)),
    paymentDetails,
    qrUrl,
    timezone: society.data.timezone,
    unitLabel: society.data.unit_label,
    suspended: context.societyStatus === 'suspended',
  };
}

export async function getBillingAdminContext() {
  const { context, societyId } = await getContext('billing:charges:read');
  const [society, config] = await Promise.all([
    context.db
      .from('societies')
      .select('timezone, unit_label')
      .eq('id', societyId)
      .single(),
    context.db
      .from('module_configs')
      .select('settings')
      .eq('society_id', societyId)
      .eq('module_key', 'billing')
      .single(),
  ]);
  if (society.error || config.error) {
    throw new Error('The billing configuration could not be loaded.');
  }
  const suspended = context.societyStatus === 'suspended';
  return {
    canManage:
      !suspended &&
      hasPermission(context.roles, 'billing', 'billing:bills:manage'),
    canExportMonthlyCollection: hasPermission(
      context.roles,
      'billing',
      'billing:monthly_report:export',
    ),
    canFollowUpDues: hasPermission(
      context.roles,
      'billing',
      'billing:dues_follow_up:read',
    ),
    canReviewWaivers: hasPermission(
      context.roles,
      'billing',
      'billing:waivers:review',
    ),
    suspended,
    timezone: society.data.timezone,
    unitLabel: society.data.unit_label,
    settings: {
      ...DEFAULT_BILLING_SETTINGS,
      ...billingSettingsSchema.parse(config.data.settings),
    },
  };
}
