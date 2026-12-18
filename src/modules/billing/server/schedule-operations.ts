// Authorize P77 dated-rate transfer, communication and return operations.
import 'server-only';
import { z } from 'zod';
import { authorizeRequest } from '@/core/permissions/authorize';
import { billingRpc as rpc } from '@/modules/billing/server/queries';
import {
  billingMaintenanceBreakdownSchema,
  maintenanceScheduleCommunicationInputSchema,
  maintenanceSchedulePrepareInputSchema,
  maintenanceScheduleReturnInputSchema,
  maintenanceScheduleReviewSchema,
} from '@/modules/billing/schemas/generation-validation';
import {
  getContext,
  parseInput,
} from '@/modules/billing/server/service-helpers';

async function maintenanceReadContext() {
  const result = await getContext('billing:charges:read');
  authorizeRequest(result.context, {
    moduleKey: 'expense',
    permission: 'expense:list',
    write: false,
  });
  return result;
}

async function maintenanceWriteContext(requestId: string) {
  const result = await getContext('billing:charges:manage', true, requestId);
  authorizeRequest(result.context, {
    moduleKey: 'expense',
    permission: 'expense:manage',
    write: true,
  });
  return result;
}

export async function getBillingMaintenanceSchedules() {
  const { context, societyId } = await maintenanceReadContext();
  return rpc(
    context,
    'billing_maintenance_schedule_review',
    { p_society_id: societyId },
    maintenanceScheduleReviewSchema,
  );
}

export async function prepareBillingMaintenanceSchedule(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await maintenanceWriteContext(requestId);
  const parsed = parseInput(maintenanceSchedulePrepareInputSchema, input);
  return rpc(
    context,
    'billing_prepare_maintenance_schedule',
    {
      p_society_id: societyId,
      p_version_id: parsed.versionId,
      p_mappings: parsed.mappings.map((mapping) => ({
        charge_type_id: mapping.chargeTypeId,
        months: mapping.months,
      })),
      p_request_id: parsed.clientRequestId,
    },
    z.array(z.uuid()),
  );
}

export async function communicateBillingMaintenanceSchedule(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await maintenanceWriteContext(requestId);
  const parsed = parseInput(maintenanceScheduleCommunicationInputSchema, input);
  return rpc(
    context,
    'billing_communicate_maintenance_schedule',
    {
      p_society_id: societyId,
      p_version_id: parsed.versionId,
      p_channel: parsed.channel,
      p_announced_on: parsed.announcedOn,
      p_external_reference:
        parsed.channel === 'external' ? parsed.reference : null,
      p_client_request_id: parsed.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
  );
}

export async function returnBillingMaintenanceToSetup(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await maintenanceWriteContext(requestId);
  const parsed = parseInput(maintenanceScheduleReturnInputSchema, input);
  return rpc(
    context,
    'billing_return_maintenance_to_setup',
    {
      p_society_id: societyId,
      p_version_id: parsed.versionId,
      p_charge_type_id: parsed.chargeTypeId,
      p_channel: parsed.channel,
      p_communicated_on: parsed.communicatedOn,
      p_reference: parsed.reference,
      p_client_request_id: parsed.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
  );
}

export async function getBillingMaintenanceBreakdown(billId: string) {
  const { context, societyId } = await getContext('billing:bills:read');
  return rpc(
    context,
    'billing_maintenance_breakdown',
    {
      p_society_id: societyId,
      p_bill_id: parseInput(z.uuid(), billId),
    },
    billingMaintenanceBreakdownSchema,
  );
}
