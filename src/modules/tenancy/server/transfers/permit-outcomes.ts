// Keep renovation inspection, dispute, closure and external deposit evidence separate.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '@/core/db/validated-rpc';
import { AppError, createRequestId } from '@/core/errors';
import { authorizeRequest } from '@/core/permissions/authorize';
import { enforceRateLimit } from '@/core/rate-limit';
import { buildRequestContext } from '@/core/tenancy/request-context';
import {
  permitCloseInputSchema,
  permitDepositInputSchema,
  permitDisputeInputSchema,
  permitDisputeResolveInputSchema,
  permitInspectionInputSchema,
  permitOutcomeWorkspaceSchema,
} from '@/modules/tenancy/schemas/transfers/permit-validation';

async function outcomeContext(
  permission:
    | 'tenancy:list'
    | 'tenancy:applications:own'
    | 'tenancy:manage'
    | 'tenancy:permits:inspect',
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

export async function getTenancyPermitOutcomes() {
  const context = await buildRequestContext(createRequestId());
  if (!context.societyId) throw new AppError('FORBIDDEN');
  authorizeRequest(context, {
    moduleKey: 'tenancy',
    permission: context.roles.includes('hk_supervisor')
      ? 'tenancy:permits:inspect'
      : 'tenancy:list',
  });
  return callModuleRpc(
    context,
    'tenancy_permit_outcomes_get',
    { p_society_id: context.societyId },
    permitOutcomeWorkspaceSchema,
    'Could not load renovation inspections, disputes and deposit history.',
  );
}

export async function prepareTenancyPermitEvidenceUpload(
  context: Awaited<ReturnType<typeof outcomeContext>>['context'],
  input: unknown,
) {
  const value = parseModuleInput(
    z
      .object({
        permitId: z.uuid(),
        contentType: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
        sizeBytes: z
          .number()
          .int()
          .min(1)
          .max(5 * 1024 * 1024),
      })
      .strict(),
    input,
  );
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return callModuleRpc(
    context,
    'tenancy_permit_evidence_upload_path',
    {
      p_society_id: context.societyId,
      p_permit_id: value.permitId,
      p_content_type: value.contentType,
      p_size_bytes: value.sizeBytes,
    },
    z
      .string()
      .max(500)
      .regex(/^[0-9a-f-]+\/permits\/[0-9a-f-]+\/[0-9a-f-]+\.(pdf|jpg|png)$/),
    'The private permit evidence upload is unavailable.',
  );
}

export async function recordTenancyPermitInspection(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await outcomeContext(
    'tenancy:permits:inspect',
    true,
    requestId,
  );
  const value = parseModuleInput(permitInspectionInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_permit_inspection_record',
    {
      p_society_id: societyId,
      p_permit_id: value.permitId,
      p_phase: value.phase,
      p_result: value.result,
      p_notes: value.notes,
      p_evidence_path: value.evidencePath,
      p_assigned_membership_id: value.assignedMembershipId,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The renovation inspection was not recorded.',
  );
}

export async function raiseTenancyPermitDispute(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await outcomeContext(
    'tenancy:applications:own',
    true,
    requestId,
  );
  const value = parseModuleInput(permitDisputeInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_permit_dispute_raise',
    {
      p_society_id: societyId,
      p_permit_id: value.permitId,
      p_expected_version: value.expectedVersion,
      p_summary: value.summary,
      p_evidence_path: value.evidencePath,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The permit dispute was not raised.',
  );
}

export async function resolveTenancyPermitDispute(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await outcomeContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const value = parseModuleInput(permitDisputeResolveInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_permit_dispute_resolve',
    {
      p_society_id: societyId,
      p_dispute_id: value.disputeId,
      p_expected_version: value.expectedVersion,
      p_outcome: value.outcome,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The permit dispute was not resolved.',
  );
}

export async function closeTenancyPermit(input: unknown, requestId: string) {
  const { context, societyId } = await outcomeContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const value = parseModuleInput(permitCloseInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_permit_close',
    {
      p_society_id: societyId,
      p_permit_id: value.permitId,
      p_expected_version: value.expectedVersion,
      p_outcome: value.outcome,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The permit was not closed. Resolve disputes and record a passing after-check first.',
  );
}

export async function recordTenancyPermitDeposit(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await outcomeContext(
    'tenancy:manage',
    true,
    requestId,
  );
  const value = parseModuleInput(permitDepositInputSchema, input);
  return callModuleRpc(
    context,
    'tenancy_permit_deposit_record',
    {
      p_society_id: societyId,
      p_permit_id: value.permitId,
      p_kind: value.kind,
      p_amount_paise: value.amountPaise,
      p_effective_on: value.effectiveOn,
      p_external_reference: value.externalReference,
      p_reason: value.reason,
      p_evidence_path: value.evidencePath,
      p_client_request_id: value.clientRequestId,
      p_request_id: context.requestId,
    },
    z.uuid(),
    'The external deposit evidence was not recorded.',
  );
}
