// Authorize and validate repair operations without changing ordinary request paths.
import 'server-only';

import { z } from 'zod';
import { AppError } from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { sendNotificationPushesForRequest } from '../../../core/privileged/notification-delivery';
import {
  repairCheckInputSchema,
  repairCheckQueueSchema,
  repairCostInputSchema,
  repairDetailSchema,
  repairEndUnverifiedInputSchema,
  repairEstimateAnswerInputSchema,
  repairEstimateInputSchema,
  repairFamilyPermissionInputSchema,
  repairInviteInputSchema,
  repairReportLinkInputSchema,
  repairSourceChoicesSchema,
  repairSourceLinkInputSchema,
  repairStageSubmitInputSchema,
  repairStagesInputSchema,
  repairStockInputSchema,
  repairTriageInputSchema,
  repairVisitConfirmInputSchema,
  repairVisitInputSchema,
  repairVisitPassInputSchema,
} from '../schemas/repair-validation';
import { serviceRequestRpc } from './queries';
import { getContext, parseInput } from './service-helpers';

const uuidResult = z.uuid();
const versionResult = z
  .object({
    id: uuidResult,
    version: z.number().int().positive(),
  })
  .strict();
const passResult = z
  .object({
    id: uuidResult,
    code: z.string(),
    unit_id: uuidResult,
    visitor_name: z.string(),
    valid_from: z.iso.datetime({ offset: true }),
    valid_to: z.iso.datetime({ offset: true }),
    vehicle_no: z.string().nullable(),
    status: z.enum(['active', 'used', 'cancelled']),
  })
  .strict();

async function mutate(
  permission:
    'request:assign' | 'request:repair:participate' | 'request:repair:verify',
  requestId: string,
) {
  return getContext(permission, true, requestId);
}

async function notify(requestId: string) {
  await sendNotificationPushesForRequest(requestId);
}

export async function getServiceRequestRepair(requestId: string) {
  const { context, societyId } = await getContext('request:list');
  const parsed = uuidResult.safeParse(requestId);
  if (!parsed.success) throw new AppError('NOT_FOUND');
  return serviceRequestRpc(
    context,
    'request_repair_get',
    { p_society_id: societyId, p_request_id: parsed.data },
    repairDetailSchema.nullable(),
  );
}

export async function getRepairCheckQueue() {
  const { context, societyId } = await getContext('request:repair:verify');
  return serviceRequestRpc(
    context,
    'request_repair_check_queue',
    { p_society_id: societyId },
    repairCheckQueueSchema,
  );
}

export async function getRepairSourceChoices() {
  const { context, societyId } = await getContext('request:assign');
  return serviceRequestRpc(
    context,
    'request_repair_source_choices',
    { p_society_id: societyId },
    repairSourceChoicesSchema,
  );
}

export async function triageRepair(input: unknown, requestId: string) {
  const { context, societyId } = await mutate('request:assign', requestId);
  const value = parseInput(repairTriageInputSchema, input);
  const result = await serviceRequestRpc(
    context,
    'request_repair_triage',
    {
      p_society_id: societyId,
      p_request_id: value.requestId,
      p_responsibility: value.responsibility,
      p_reason: value.reason,
      p_parent_repair_id: value.parentRepairId,
      p_expected_request_version: value.expectedRequestVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    versionResult,
    { retryOnDuplicate: true },
  );
  await notify(requestId);
  return result;
}

export async function linkRepairReport(input: unknown, requestId: string) {
  const { context, societyId } = await mutate('request:assign', requestId);
  const value = parseInput(repairReportLinkInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_repair_link_report',
    {
      p_society_id: societyId,
      p_repair_id: value.repairId,
      p_request_id: value.requestId,
      p_reason: value.reason,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    uuidResult,
    { retryOnDuplicate: true },
  );
}

export async function inviteRepairParticipant(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await mutate(
    'request:repair:participate',
    requestId,
  );
  const value = parseInput(repairInviteInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_repair_invite_participant',
    {
      p_society_id: societyId,
      p_repair_id: value.repairId,
      p_occupancy_id: value.occupancyId,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    uuidResult,
    { retryOnDuplicate: true },
  );
}

export async function setRepairFamilyPermission(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await mutate(
    'request:repair:participate',
    requestId,
  );
  const value = parseInput(repairFamilyPermissionInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_repair_family_permission',
    {
      p_society_id: societyId,
      p_repair_id: value.repairId,
      p_participant_id: value.participantId,
      p_active: value.active,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    uuidResult,
    { retryOnDuplicate: true },
  );
}

export async function reviseRepairEstimate(input: unknown, requestId: string) {
  const { context, societyId } = await mutate('request:assign', requestId);
  const value = parseInput(repairEstimateInputSchema, input);
  const result = await serviceRequestRpc(
    context,
    'request_repair_revise_estimate',
    {
      p_society_id: societyId,
      p_repair_id: value.repairId,
      p_payer: value.payer,
      p_scope: value.scope,
      p_labour_paise: value.labourPaise,
      p_material_ceiling_paise: value.materialCeilingPaise,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.object({ id: uuidResult }).passthrough(),
    { retryOnDuplicate: true },
  );
  await notify(requestId);
  return result;
}

export async function answerRepairEstimate(input: unknown, requestId: string) {
  const { context, societyId } = await mutate(
    'request:repair:participate',
    requestId,
  );
  const value = parseInput(repairEstimateAnswerInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_repair_answer_estimate',
    {
      p_society_id: societyId,
      p_repair_id: value.repairId,
      p_estimate_id: value.estimateId,
      p_decision: value.decision,
      p_reason: value.reason,
      p_adult_declaration: value.adultDeclaration,
      p_expected_version: value.expectedVersion,
      p_expected_revision: value.expectedRevision,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.object({}).passthrough(),
  );
}

export async function planRepairStages(input: unknown, requestId: string) {
  const { context, societyId } = await mutate('request:assign', requestId);
  const value = parseInput(repairStagesInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_repair_plan_stages',
    {
      p_society_id: societyId,
      p_repair_id: value.repairId,
      p_stages: value.stages,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z
      .object({
        stage_ids: z.array(uuidResult),
        version: z.number().int().positive(),
      })
      .strict(),
  );
}

export async function proposeRepairVisit(input: unknown, requestId: string) {
  const { context, societyId } = await mutate('request:assign', requestId);
  const value = parseInput(repairVisitInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_repair_propose_visit',
    {
      p_society_id: societyId,
      p_repair_id: value.repairId,
      p_stage_id: value.stageId,
      p_proposed_from: value.proposedFrom,
      p_proposed_to: value.proposedTo,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    uuidResult,
  );
}

export async function confirmRepairVisit(input: unknown, requestId: string) {
  const { context, societyId } = await mutate(
    'request:repair:participate',
    requestId,
  );
  const value = parseInput(repairVisitConfirmInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_repair_confirm_visit',
    {
      p_society_id: societyId,
      p_visit_id: value.visitId,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    uuidResult,
  );
}

export async function createRepairVisitPass(input: unknown, requestId: string) {
  const { context, societyId } = await mutate(
    'request:repair:participate',
    requestId,
  );
  authorizeRequest(context, {
    moduleKey: 'visitor',
    permission: 'visitor:preapproval:create',
    write: true,
  });
  const value = parseInput(repairVisitPassInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_repair_visit_pass_create',
    {
      p_society_id: societyId,
      p_visit_id: value.visitId,
      p_visitor_name: value.visitorName,
      p_vehicle_no: value.vehicleNo,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_id: requestId,
    },
    passResult,
  );
}

export async function submitRepairStage(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'request:update',
    true,
    requestId,
  );
  const value = parseInput(repairStageSubmitInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_repair_submit_stage',
    {
      p_society_id: societyId,
      p_stage_id: value.stageId,
      p_work_note: value.workNote,
      p_evidence_reference: value.evidenceReference,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    uuidResult,
  );
}

export async function checkRepairStage(input: unknown, requestId: string) {
  const { context, societyId } = await mutate(
    'request:repair:verify',
    requestId,
  );
  const value = parseInput(repairCheckInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_repair_check_stage',
    {
      p_society_id: societyId,
      p_attempt_id: value.attemptId,
      p_result: value.result,
      p_defects: value.defects,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    versionResult,
  );
}

export async function recordRepairStock(input: unknown, requestId: string) {
  const { context, societyId } = await getContext(
    'request:repair:verify',
    true,
    requestId,
  );
  authorizeRequest(context, {
    moduleKey: 'housekeeping',
    permission: 'stock:manage',
    write: true,
  });
  const value = parseInput(repairStockInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_repair_stock_record',
    {
      p_society_id: societyId,
      p_repair_id: value.repairId,
      p_item_id: value.itemId,
      p_kind: value.kind,
      p_quantity: value.quantity,
      p_effective_date: value.effectiveDate,
      p_vendor: value.vendor,
      p_purpose: value.purpose,
      p_cost_paise: value.costPaise,
      p_original_issue_transaction_id: value.originalIssueTransactionId,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    uuidResult,
  );
}

export async function recordRepairCost(input: unknown, requestId: string) {
  const { context, societyId } = await mutate('request:assign', requestId);
  const value = parseInput(repairCostInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_repair_cost_evidence_record',
    {
      p_society_id: societyId,
      p_repair_id: value.repairId,
      p_kind: value.kind,
      p_description: value.description,
      p_amount_paise: value.amountPaise,
      p_evidence_reference: value.evidenceReference,
      p_effective_date: value.effectiveDate,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    uuidResult,
  );
}

export async function endRepairUnverified(input: unknown, requestId: string) {
  const { context, societyId } = await mutate('request:assign', requestId);
  const value = parseInput(repairEndUnverifiedInputSchema, input);
  return serviceRequestRpc(
    context,
    'request_repair_end_unverified',
    {
      p_society_id: societyId,
      p_repair_id: value.repairId,
      p_reason: value.reason,
      p_contact_evidence: value.contactEvidence,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.object({ id: uuidResult, state: z.literal('unverified') }).strict(),
  );
}

export async function linkRepairEvidence(input: unknown, requestId: string) {
  const { context, societyId } = await mutate('request:assign', requestId);
  const value = parseInput(repairSourceLinkInputSchema, input);
  if (value.sourceKind === 'amc_stop') {
    authorizeRequest(context, {
      moduleKey: 'amc',
      permission: 'amc:list',
    });
  } else {
    authorizeRequest(context, {
      moduleKey: 'vendor',
      permission: 'vendor:list',
    });
  }
  return serviceRequestRpc(
    context,
    'request_repair_source_link',
    {
      p_society_id: societyId,
      p_repair_id: value.repairId,
      p_source_kind: value.sourceKind,
      p_source_id: value.sourceId,
      p_invoice_allocation_id: value.invoiceAllocationId,
      p_expected_version: value.expectedVersion,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.object({ id: uuidResult, version: z.number().int().positive() }).strict(),
  );
}
