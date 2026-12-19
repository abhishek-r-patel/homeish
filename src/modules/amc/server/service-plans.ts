// Preview fixed AMC service dates without converting existing visit-based estimates.
import 'server-only';
import { z } from 'zod';
import { AppError, createRequestId } from '../../../core/errors';
import {
  callModuleRpc,
  parseModuleInput,
} from '../../../core/db/validated-rpc';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { buildRequestContext } from '../../../core/tenancy/request-context';
import {
  amcServicePlanConfirmInputSchema,
  amcServicePlanConfirmSchema,
  amcServicePlanReviseInputSchema,
  amcServiceVisitInputSchema,
  amcServiceAttemptReviewInputSchema,
  amcServiceAttemptReassignInputSchema,
  amcServiceRoundsSchema,
  amcServicePlanPreviewInputSchema,
  amcServicePlanPreviewSchema,
} from '../schemas/service-plan';
import {
  FILE_CONTENT_TYPES,
  verifyFileAttachment,
} from '../../../core/files/attachments';

export async function previewAmcServicePlan(
  input: unknown,
  requestId = createRequestId(),
) {
  const values = parseModuleInput(amcServicePlanPreviewInputSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, { moduleKey: 'amc', permission: 'amc:list' });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return callModuleRpc(
    context,
    'amc_service_plan_preview',
    {
      p_society_id: context.societyId,
      p_contract_id: values.contractId,
      p_first_due_date: values.firstDueDate,
      p_frequency: values.servicesPerYear,
      p_notice_days: values.noticeDays,
    },
    amcServicePlanPreviewSchema,
    'Could not preview the fixed service dates. Check the first due date and contract term.',
  );
}

export async function getAmcServiceRounds(contractId?: string) {
  const context = await buildRequestContext(createRequestId());
  authorizeRequest(context, { moduleKey: 'amc', permission: 'amc:list' });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return callModuleRpc(
    context,
    'amc_service_rounds_get',
    {
      p_society_id: context.societyId,
      p_contract_id: contractId ?? null,
    },
    amcServiceRoundsSchema,
    'Could not load the fixed service rounds. Refresh and retry.',
  );
}

export async function recordAmcServiceVisit(input: unknown, requestId: string) {
  const values = parseModuleInput(amcServiceVisitInputSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'amc',
    permission: 'amc:manage',
    write: true,
  });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  if (values.documentPath) {
    await verifyFileAttachment(context, {
      bucket: 'amc-files',
      contentTypes: FILE_CONTENT_TYPES,
      societyId: context.societyId,
      path: values.documentPath,
      ownerPath: values.documentPath.split('/').slice(0, -1).join('/'),
    });
  }
  return callModuleRpc(
    context,
    'amc_service_visit_record',
    {
      p_society_id: context.societyId,
      p_round_id: values.roundId,
      p_visit_date: values.visitDate,
      p_summary: values.summary,
      p_technician: values.technician,
      p_document_path: values.documentPath,
      p_stops: values.stops,
      p_client_request_id: values.clientRequestId,
      p_request_trace: context.requestId,
    },
    z.object({
      visit_id: z.uuid(),
      round_id: z.uuid(),
      attempts: z.array(
        z.object({
          id: z.uuid(),
          stop_id: z.uuid(),
          attempt_number: z.number().int().positive(),
          work_state: z.enum(['attempted', 'partial', 'completed']),
        }),
      ),
    }),
    'The shared service report was not saved. Refresh the round and try again.',
  );
}

export async function reviewAmcServiceAttempt(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(amcServiceAttemptReviewInputSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'amc',
    permission: 'amc:manage',
    write: true,
  });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return callModuleRpc(
    context,
    'amc_service_attempt_review',
    {
      p_society_id: context.societyId,
      p_attempt_id: values.attemptId,
      p_decision: values.decision,
      p_reason: values.reason,
      p_responsible_membership_id: values.responsibleMembershipId,
      p_follow_up_on: values.followUpOn,
      p_request_trace: context.requestId,
    },
    z.object({
      id: z.uuid(),
      attempt_id: z.uuid(),
      stop_id: z.uuid(),
      decision: z.enum(['accepted', 'disputed']),
      created_at: z.iso.datetime({ offset: true }),
    }),
    'The service result was not reviewed. Refresh the attempt and check its current state.',
  );
}

export async function reassignAmcServiceAttempt(
  input: unknown,
  requestId: string,
) {
  const values = parseModuleInput(amcServiceAttemptReassignInputSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'amc',
    permission: 'amc:manage',
    write: true,
  });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return callModuleRpc(
    context,
    'amc_service_attempt_reassign',
    {
      p_society_id: context.societyId,
      p_attempt_id: values.attemptId,
      p_membership_id: values.membershipId,
      p_follow_up_on: values.followUpOn,
      p_reason: values.reason,
      p_request_trace: context.requestId,
    },
    z.object({
      id: z.uuid(),
      attempt_id: z.uuid(),
      responsible_membership_id: z.uuid(),
      follow_up_on: z.iso.date(),
    }),
    'The follow-up was not reassigned. Choose an active administrator and future date.',
  );
}

export async function confirmAmcServicePlan(input: unknown, requestId: string) {
  const values = parseModuleInput(amcServicePlanConfirmInputSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'amc',
    permission: 'amc:manage',
    write: true,
  });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return callModuleRpc(
    context,
    'amc_service_plan_confirm',
    {
      p_society_id: context.societyId,
      p_contract_id: values.contractId,
      p_first_due_date: values.firstDueDate,
      p_services_per_year: values.servicesPerYear,
      p_notice_days: values.noticeDays,
      p_dates: values.dates,
      p_contract_wide: values.contractWide,
      p_asset_ids: values.assetIds,
      p_reason: values.reason,
      p_expected_contract_version: values.expectedContractVersion,
      p_client_request_id: values.clientRequestId,
      p_request_trace: context.requestId,
    },
    amcServicePlanConfirmSchema,
    'The fixed plan was not saved. Preview the current contract and confirm the exact dates and scope.',
  );
}

export async function reviseAmcServicePlan(input: unknown, requestId: string) {
  const values = parseModuleInput(amcServicePlanReviseInputSchema, input);
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'amc',
    permission: 'amc:manage',
    write: true,
  });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  return callModuleRpc(
    context,
    'amc_service_plan_revise',
    {
      p_society_id: context.societyId,
      p_contract_id: values.contractId,
      p_plan_id: values.planId,
      p_first_due_date: values.firstDueDate,
      p_services_per_year: values.servicesPerYear,
      p_notice_days: values.noticeDays,
      p_dates: values.dates,
      p_contract_wide: values.contractWide,
      p_asset_ids: values.assetIds,
      p_reason: values.reason,
      p_expected_contract_version: values.expectedContractVersion,
      p_request_trace: context.requestId,
    },
    z.object({
      plan_id: z.uuid(),
      revision: z.number().int().positive(),
      dates: z.array(z.iso.date()),
    }),
    'The fixed plan was not revised. Preview unchanged history, current dates and the active contract before retrying.',
  );
}
