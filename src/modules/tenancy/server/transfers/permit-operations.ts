// Coordinate renovation terms, party confirmations and revocable Visitor passes.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '@/core/db/validated-rpc';
import { AppError, createRequestId } from '@/core/errors';
import { authorizeRequest } from '@/core/permissions/authorize';
import { enforceRateLimit } from '@/core/rate-limit';
import { buildRequestContext } from '@/core/tenancy/request-context';
import {
  permitChangeInputSchema,
  permitConfirmationInputSchema,
  permitDecisionInputSchema,
  permitPassBatchInputSchema,
  permitProposeInputSchema,
  permitWorkspaceSchema,
} from '@/modules/tenancy/schemas/transfers/permit-validation';

async function permitContext(
  permission:
    | 'tenancy:list'
    | 'tenancy:applications:own'
    | 'tenancy:consent'
    | 'tenancy:manage',
  write: boolean,
  requestId?: string,
) {
  const context = await buildRequestContext(requestId ?? createRequestId());
  authorizeRequest(context, { moduleKey: 'tenancy', permission, write });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  if (write) {
    await enforceRateLimit(
      'otherWritesUserMinute',
      context.userId,
      context.requestId,
    );
  }
  return { context, societyId: context.societyId };
}

export async function getTenancyPermitWorkspace() {
  const { context, societyId } = await permitContext('tenancy:list', false);
  return callModuleRpc(
    context,
    'tenancy_permits_get',
    { p_society_id: societyId },
    permitWorkspaceSchema,
    'Could not load private renovation permits.',
  );
}

export async function proposeTenancyPermit(input: unknown, requestId: string) {
  const { context, societyId } = await permitContext(
    'tenancy:applications:own',
    true,
    requestId,
  );
  const value = parseModuleInput(permitProposeInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_permit_propose',
    {
      p_society_id: societyId,
      p_application_id: value.applicationId,
      p_scope: value.scope,
      p_starts_on: value.startsOn,
      p_ends_on: value.endsOn,
      p_allowed_start_time: value.allowedStartTime,
      p_allowed_end_time: value.allowedEndTime,
      p_allowed_weekdays: value.allowedWeekdays,
      p_excluded_dates: value.excludedDates,
      p_debris_terms: value.debrisTerms,
      p_restrictions: value.restrictions,
      p_payer_shares: value.payerShares.map((share) => ({
        membership_id: share.membershipId,
        amount_paise: String(share.amountPaise),
      })),
      p_owner_notification_reference: value.ownerNotificationReference,
      p_work_evidence_reference: value.workEvidenceReference,
      p_workers: value.workers.map((worker) => ({
        name: worker.name,
        trade: worker.trade,
      })),
      p_before_inspection_passed: value.beforeInspectionPassed,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The renovation permit was not proposed. Current scope, payer and schedule facts are required.',
  );
}

export async function confirmTenancyPermitTerms(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await permitContext(
    'tenancy:consent',
    true,
    requestId,
  );
  const value = parseModuleInput(permitConfirmationInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_permit_confirm',
    {
      p_society_id: societyId,
      p_permit_id: value.permitId,
      p_expected_version: value.expectedVersion,
      p_kind: value.decisionKind,
      p_accepted: value.accepted,
      p_outside_reference: value.outsideReference,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The exact permit terms could not be confirmed.',
  );
}

export async function decideTenancyPermit(input: unknown, requestId: string) {
  const { context, societyId } = await permitContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const value = parseModuleInput(permitDecisionInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_permit_decide',
    {
      p_society_id: societyId,
      p_permit_id: value.permitId,
      p_expected_version: value.expectedVersion,
      p_decision: value.decision,
      p_reason: value.reason,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The renovation permit was not decided. Current payer, schedule and before-check are required.',
  );
}

export async function changeTenancyPermit(input: unknown, requestId: string) {
  const { context, societyId } = await permitContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const value = parseModuleInput(permitChangeInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_permit_change',
    {
      p_society_id: societyId,
      p_permit_id: value.permitId,
      p_expected_version: value.expectedVersion,
      p_action: value.action,
      p_reason: value.reason,
      p_starts_on: value.startsOn,
      p_ends_on: value.endsOn,
      p_allowed_start_time: value.allowedStartTime,
      p_allowed_end_time: value.allowedEndTime,
      p_workers: value.workers
        ? value.workers.map((worker) => ({
            name: worker.name,
            trade: worker.trade,
          }))
        : null,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The permit change was not saved.',
  );
}

export async function prepareTenancyPermitPasses(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await permitContext(
    'tenancy:list',
    true,
    requestId,
  );
  authorizeRequest(context, {
    moduleKey: 'visitor',
    permission: 'visitor:preapproval:create',
    write: true,
  });
  const value = parseModuleInput(permitPassBatchInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_permit_passes_prepare',
    {
      p_society_id: societyId,
      p_permit_id: value.permitId,
      p_visit_on: value.visitDate,
      p_worker_ids: value.workerIds,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.array(
      z
        .object({
          visit_id: z.uuid(),
          worker_id: z.uuid(),
          code: z.string().regex(/^[0-9]{6}$/),
          state: z.enum(['ready', 'inside', 'checked_out', 'invalidated']),
        })
        .strict(),
    ),
    'The worker passes could not be prepared. A valid permit and roster are required.',
  );
}
