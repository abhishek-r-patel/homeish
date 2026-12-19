// Authorise same-occupancy lease renewal proposals, confirmations and decisions.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '@/core/db/validated-rpc';
import { AppError, createRequestId } from '@/core/errors';
import { authorizeRequest } from '@/core/permissions/authorize';
import { enforceRateLimit } from '@/core/rate-limit';
import { buildRequestContext } from '@/core/tenancy/request-context';
import {
  transitionMoveRenewalsSchema,
  transitionRenewalConfirmInputSchema,
  transitionRenewalDecisionInputSchema,
  transitionRenewalInputSchema,
  transitionRenewalSchema,
} from '../../schemas/moves/transition-validation';

async function renewalContext(
  permission:
    'tenancy:list' | 'tenancy:create' | 'tenancy:consent' | 'tenancy:manage',
  write: boolean,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'tenancy', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  if (write) {
    await enforceRateLimit('otherWritesUserMinute', context.userId, requestId);
  }
  return { context, societyId: context.societyId };
}

export async function getTenancyRenewals(occupancyId: unknown) {
  const { context, societyId } = await renewalContext('tenancy:list', false);
  return callModuleRpc(
    context,
    'tenancy_renewals_get',
    {
      p_society_id: societyId,
      p_occupancy_id: parseModuleInput(z.uuid(), occupancyId),
    },
    z.array(transitionRenewalSchema),
    'Could not load the private lease renewals.',
  );
}

export async function getMoveTenancyRenewals(moveId: unknown) {
  const { context, societyId } = await renewalContext('tenancy:list', false);
  return callModuleRpc(
    context,
    'tenancy_move_renewals_get',
    {
      p_society_id: societyId,
      p_move_id: parseModuleInput(z.uuid(), moveId),
    },
    transitionMoveRenewalsSchema,
    'Could not load renewals for this active tenant.',
  );
}

export async function proposeTenancyRenewal(input: unknown, requestId: string) {
  const { context, societyId } = await renewalContext(
    'tenancy:create',
    true,
    requestId,
  );
  const values = parseModuleInput(transitionRenewalInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_renewal_propose',
    {
      p_society_id: societyId,
      p_renewal_id: values.renewalId,
      p_occupancy_id: values.occupancyId,
      p_starts_on: values.startsOn,
      p_expires_on: values.expiresOn,
      p_agreement_type: values.agreementType,
      p_agreement_path: values.agreementPath,
      p_content_type: values.contentType,
      p_size_bytes: values.sizeBytes,
      p_expected_version: values.expectedVersion,
      p_client_request_id: values.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The renewal was not proposed. Refresh the occupancy, current move and private agreement.',
  );
}

export async function confirmTenancyRenewal(input: unknown, requestId: string) {
  const { context, societyId } = await renewalContext(
    'tenancy:consent',
    true,
    requestId,
  );
  const values = parseModuleInput(transitionRenewalConfirmInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_renewal_confirm',
    {
      p_society_id: societyId,
      p_renewal_id: values.renewalId,
      p_expected_version: values.expectedVersion,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'This exact renewal version could not be confirmed.',
  );
}

export async function decideTenancyRenewal(input: unknown, requestId: string) {
  const { context, societyId } = await renewalContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const values = parseModuleInput(transitionRenewalDecisionInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_renewal_decide',
    {
      p_society_id: societyId,
      p_renewal_id: values.renewalId,
      p_expected_version: values.expectedVersion,
      p_decision: values.decision,
      p_reason: values.reason,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The renewal decision was not saved. Current confirmations and move status are required.',
  );
}
