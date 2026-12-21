// Authorize billing setup and keep configuration changes atomic and validated.
import 'server-only';
import { z } from 'zod';

import { isBillingQrPath } from '../../../core/files/attachments';
import { hasPermission } from '../../../core/permissions';

import { getModuleSettingAccess } from '../../../core/modules/setting-access';
import { billingRpc as rpc, readBillingPaymentDetails } from './queries';
import {
  billingInterestRateInputSchema,
  billingInterestSettingsSchema,
  billingSettingsUpdateInputSchema,
  billingSettingsSchema,
  chargeFormSchema,
  chargeTypeSchema,
  DEFAULT_BILLING_SETTINGS,
} from '../schemas/validation';
import {
  billingEstimateInputSchema,
  billingEstimateSchema,
} from '../schemas/generation-validation';

import { getContext, parseInput } from './service-helpers';

export async function getBillingSetup() {
  const { context, societyId } = await getContext('billing:charges:read');
  const [charges, paymentDetails, societyResult, settingsResult, interest] =
    await Promise.all([
      rpc(
        context,
        'billing_charges_list',
        { p_society_id: societyId },
        z.array(chargeTypeSchema),
      ),
      readBillingPaymentDetails(context, societyId),
      context.db
        .from('societies')
        .select('timezone')
        .eq('id', societyId)
        .single(),
      context.db
        .from('module_configs')
        .select('settings,updated_at')
        .eq('society_id', societyId)
        .eq('module_key', 'billing')
        .single(),
      rpc(
        context,
        'billing_interest_settings_get',
        { p_society_id: societyId },
        billingInterestSettingsSchema,
      ),
    ]);
  if (societyResult.error || settingsResult.error) {
    throw new Error('The billing configuration could not be loaded.');
  }
  const canManage =
    context.societyStatus !== 'suspended' &&
    hasPermission(context.roles, 'billing', 'billing:charges:manage');
  let pendingQrPaths: string[] = [];
  if (canManage) {
    const directory = `${societyId}/billing-qr`;
    const { data: files, error } = await context.db.storage
      .from('society-assets')
      .list(directory, { limit: 3 });
    if (error) throw new Error('Unattached QR images could not be loaded.');
    pendingQrPaths = files
      .map((file) => `${directory}/${file.name}`)
      .filter(
        (path) =>
          path !== paymentDetails?.qr_path && isBillingQrPath(path, societyId),
      );
  }
  let qrUrl: string | null = null;
  if (paymentDetails?.qr_path) {
    const { data, error } = await context.db.storage
      .from('society-assets')
      .createSignedUrl(paymentDetails.qr_path, 300);
    if (error || !data)
      throw new Error('The society QR image could not be loaded.');
    qrUrl = data.signedUrl;
  }
  const settingAccess = await getModuleSettingAccess('billing', context);
  return {
    charges,
    paymentDetails,
    pendingQrPaths,
    qrUrl,
    societyId,
    timezone: societyResult.data.timezone,
    settings: {
      ...DEFAULT_BILLING_SETTINGS,
      ...billingSettingsSchema.parse(settingsResult.data.settings),
    },
    settingsUpdatedAt: settingsResult.data.updated_at,
    interest,
    canManage,
    settingsAccess: Object.fromEntries(settingAccess),
    suspended: context.societyStatus === 'suspended',
  };
}

export async function acknowledgeBillingInterest(requestId: string) {
  const { context, societyId } = await getContext(
    'billing:settings:manage',
    true,
    requestId,
  );
  return rpc(
    context,
    'billing_interest_acknowledge',
    { p_society_id: societyId, p_request_id: context.requestId },
    z.iso.datetime({ offset: true }),
  );
}

export async function saveBillingInterestRate(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await getContext(
    'billing:settings:manage',
    true,
    requestId,
  );
  const value = parseInput(billingInterestRateInputSchema, input);
  return rpc(
    context,
    'billing_interest_rate_save',
    {
      p_society_id: societyId,
      p_mode: value.mode,
      p_rate_basis_points: value.ratePercent,
      p_effective_on: value.effectiveDate,
      p_society_decision_reference: value.societyDecisionReference,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
  );
}

export async function updateBillingSettings(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:settings:manage',
    true,
    requestId,
  );
  const settings = parseInput(billingSettingsUpdateInputSchema, input);
  return rpc(
    context,
    'billing_settings_update',
    {
      p_society_id: societyId,
      p_due_day: String(settings.dueDay),
      p_rounding: settings.rounding,
      p_bill_email_on_publish: settings.billEmailOnPublish,
      p_correction_committee_alert: settings.correctionCommitteeAlert,
      p_waiver_committee_approval: settings.waiverCommitteeApproval,
      p_expected_updated_at: settings.expectedUpdatedAt,
      p_request_id: context.requestId,
    },
    z.object({
      settings: billingSettingsSchema,
      updated_at: z.iso.datetime({ offset: true }),
    }),
  );
}

export async function saveBillingCharge(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:charges:manage',
    true,
    requestId,
  );
  const charge = parseInput(chargeFormSchema, input);
  return rpc(
    context,
    'billing_charge_save',
    {
      p_society_id: societyId,
      p_id: charge.id,
      p_name: charge.name,
      p_method: charge.method,
      p_amount_paise: charge.amountPaise,
      p_active: charge.active,
      p_expected_updated_at: charge.expectedUpdatedAt,
      p_request_id: context.requestId,
      p_eligibility: charge.eligibility,
      p_base_charge_type_id: charge.baseChargeTypeId,
      p_percent_basis_points: charge.percentBasisPoints,
    },
    chargeTypeSchema,
  );
}

export async function estimateBilling(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:charges:read',
    false,
    requestId,
  );
  const estimate = parseInput(billingEstimateInputSchema, input);
  const customAmounts = estimate.customAmounts.map((item) => ({
    charge_type_id: item.chargeTypeId,
    amount_paise: item.amountRupees,
  }));
  const result =
    estimate.unitId && estimate.periodStart
      ? await rpc(
          context,
          'billing_maintenance_estimate',
          {
            p_society_id: societyId,
            p_period_start: estimate.periodStart,
            p_unit_id: estimate.unitId,
            p_custom_amounts: customAmounts.map((item) => ({
              unit_id: estimate.unitId,
              ...item,
            })),
          },
          billingEstimateSchema.omit({ months: true, fund_breakdown: true }),
        )
      : await rpc(
          context,
          'billing_estimate',
          {
            p_society_id: societyId,
            p_area_sqft: estimate.areaSqft,
            p_occupancy: estimate.occupancy,
            p_custom_amounts: customAmounts,
          },
          billingEstimateSchema.omit({ months: true, fund_breakdown: true }),
        );
  if (!context.enabledModules.has('expense')) {
    return { ...result, months: estimate.months, fund_breakdown: [] };
  }
  const breakdown = await rpc(
    context,
    'expense_billing_estimate_breakdown',
    {
      p_society_id: societyId,
      p_lines: result.lines,
      p_months: estimate.months,
    },
    z.object({
      months: z.number().int().min(1).max(12),
      funds: z.array(
        z.object({
          fund_id: z.uuid().nullable(),
          fund_name: z.string().nullable(),
          monthly_paise: z.string().regex(/^\d+$/),
          preview_paise: z.string().regex(/^\d+$/),
        }),
      ),
    }),
  );
  return {
    ...result,
    months: breakdown.months,
    fund_breakdown: breakdown.funds,
  };
}

export async function listBillingEstimateCharges() {
  const { context, societyId } = await getContext('billing:charges:read');
  const charges = await rpc(
    context,
    'billing_charges_list',
    { p_society_id: societyId },
    z.array(chargeTypeSchema),
  );
  return charges.filter((charge) => charge.active);
}

export async function listBillingEstimateUnits() {
  const { context, societyId } = await getContext('billing:charges:read');
  const { data, error } = await context.db
    .from('units')
    .select('id,number,area_sqft')
    .eq('society_id', societyId)
    .eq('active', true)
    .order('number');
  if (error) throw new Error('Estimate flats could not be loaded.');
  return (data ?? []).map((unit) => ({
    id: unit.id,
    number: unit.number,
    areaSqft: unit.area_sqft === null ? '' : String(unit.area_sqft),
  }));
}

export async function listUnconfirmedTenantMoves(unitId: string) {
  const { context, societyId } = await getContext('billing:bills:manage', true);
  return rpc(
    context,
    'billing_unconfirmed_tenant_moves',
    {
      p_society_id: societyId,
      p_unit_id: parseInput(z.uuid(), unitId),
    },
    z.array(
      z.object({
        id: z.uuid(),
        name: z.string().nullable(),
        ended_on: z.iso.date().nullable(),
      }),
    ),
  );
}

export async function confirmTenantMoveIn(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'billing:bills:manage',
    true,
    requestId,
  );
  const move = parseInput(
    z.object({ occupantId: z.uuid(), moveInOn: z.iso.date() }).strict(),
    input,
  );
  await rpc(
    context,
    'billing_confirm_tenant_move_in',
    {
      p_society_id: societyId,
      p_occupant_id: move.occupantId,
      p_move_in_on: move.moveInOn,
      p_request_id: context.requestId,
    },
    z.null(),
  );
}
